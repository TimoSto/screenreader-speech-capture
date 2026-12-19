import { toError } from '@screenreader-speech-capture/shared/rules';
import { SeqCursor } from '../../domain/seq-cursor.js';
import type { SpeechEvent } from '../../domain/speech-event.js';
import type { SpeechLog } from '../../domain/speech-log.js';
import type { WatchEvent, WatchListener } from '../ports/in/manage-speech.js';
import type { Clock } from '../ports/out/clock.js';
import type { EventLoop } from '../ports/out/event-loop.js';
import type { SpeechEvents } from './speech-events.js';
import { abortReason } from './abort.js';

/** Entries a replay reads from the log at a time. */
export const REPLAY_PAGE = 500;

/** Entries a replay hands over before it gives other work a turn (speech capture, other requests). */
export const REPLAY_BATCH = 256;

interface FollowDeps {
  log: Pick<SpeechLog, 'page' | 'headSeq'>;
  events: Pick<SpeechEvents, 'subscribe'>;
  eventLoop: EventLoop;
}

export interface FollowOptions {
  /**
   * The reader's own pace, called after each replayed entry: a promise pauses the replay until it
   * resolves. The replay pauses every `REPLAY_BATCH` entries either way.
   */
  pace?: (() => Promise<void> | undefined) | undefined;
  /**
   * Called once, when the listener has had everything that was buffered when the follow started
   * (without `since`: after `position`). Speech that arrives during a paused replay doesn't put it
   * off. It can come before `followLog` returns, and mustn't throw.
   */
  onCaughtUp?: (() => void) | undefined;
  /**
   * Called once, when the replay is over: the listener has had everything in the log, also what came
   * during a pause, and gets new entries as they are published. It can come before `followLog`
   * returns, and mustn't throw.
   */
  onLive?: (() => void) | undefined;
  /**
   * A listener that throws ends the follow, and the error lands here, at most once. While
   * `followLog` hasn't returned yet, it throws the error instead. For that, the listener must not
   * change the log itself. Without `onError`, an error from a live event goes to `SpeechEvents`, and one
   * from a replay that had paused is lost.
   */
  onError?: ((error: unknown) => void) | undefined;
}

/**
 * Hands `listener` the log's entries after `since`, then the new events, with nothing missed or
 * repeated in between (`ManageSpeech.watch`, the wait). With `sessionId`, only that session's
 * entries (`null`: those outside sessions); `session` events always come, and so does a `clear`
 * unless it only cleared another scope. Returns a function that stops it; calling it again does
 * nothing.
 *
 * A follow is in one of three states:
 *
 * - replaying: `step` reads the log from the cursor, page by page. It may pause (the reader's pace,
 *   or to give other work a turn). Entries published meanwhile are ignored, the replay will read
 *   them. Without `since` this state is skipped.
 * - live: the replay reached the end of the log. Published entries go to the listener.
 * - stopped: by the returned function or a listener that threw. Nothing more is delivered.
 *
 * `onCaughtUp` comes first, when the replay is past what was buffered at the start; `onLive` when
 * the state becomes live, which is later if speech arrived meanwhile.
 *
 * Without `since` (`null`) no entry is replayed; the first event is `position`, the log's
 * `headSeq`, so a stream that drops before its first entry still has a cursor to reconnect with. A
 * `since` from another run is a gap: the log reports it as `truncated`. For a `since` above
 * `headSeq`, `staleSince: 'replay'` replays the whole buffer. With `'wait'` (default), only entries
 * above `since` count (that is what `since` means to the wait, which ignores `truncated`).
 */
export function followLog(
  deps: FollowDeps,
  {
    since: requested,
    sessionId,
    staleSince = 'wait',
  }: {
    since: number | null;
    sessionId: number | null | undefined;
    staleSince?: 'wait' | 'replay';
  },
  listener: WatchListener,
  { pace, onCaughtUp, onLive, onError }: FollowOptions = {},
): () => void {
  const { log, events, eventLoop } = deps;
  // Subscribed before the replay reads anything, so every entry is either in the log when the
  // replay reads it, or published afterwards and delivered live. While replaying, live entries are
  // skipped: the replay reads them from the log, in order. After it, the cursor drops those at or
  // below a `since` ahead of the log.
  let stale = staleSince === 'replay' && requested !== null && requested > log.headSeq;
  const since = stale ? 0 : requested;
  const cursor = new SeqCursor(since ?? Number.NEGATIVE_INFINITY);
  let replaying = since !== null;
  let stopped = false;
  const deliver = (event: SpeechEvent) => {
    if (event.type === 'clear' && event.sessionId !== undefined && sessionId !== undefined) {
      // Another scope was cleared: this feed's rows are untouched.
      if (event.sessionId !== sessionId) return;
    }
    if (event.type !== 'entry') return listener(event);
    if (replaying || !cursor.advance(event.entry)) return;
    if (sessionId === undefined || event.entry.sessionId === sessionId) listener(event);
  };
  const unsubscribe = events.subscribe((event) => {
    try {
      deliver(event);
    } catch (error) {
      // Going on would leave a gap: the listener didn't get this event, but would get the next ones.
      stop();
      if (!onError) throw error;
      onError(error);
    }
  });
  const stop = () => {
    stopped = true;
    unsubscribe();
  };

  if (since === null) {
    try {
      listener({ type: 'position', seq: log.headSeq });
    } catch (error) {
      stop();
      throw error;
    }
    onCaughtUp?.();
    onLive?.();
    return stop;
  }
  /** The newest `seq` buffered at the start: the replay has caught up once it is past it. */
  const head = log.headSeq;
  let caughtUp = false;
  const reportCaughtUp = () => {
    if (caughtUp) return;
    caughtUp = true;
    onCaughtUp?.();
  };
  let replayed = 0;
  /** Asked after each replayed entry: what the replay has to wait for before the next one. */
  const pause = (): Promise<void> | undefined => {
    const reader = pace?.();
    const turn = ++replayed % REPLAY_BATCH === 0 ? eventLoop.turn() : undefined;
    // Both, not just the reader: its pause may end without other work having run (`drain` can come
    // before any I/O).
    if (reader && turn) return Promise.all([reader, turn]).then(() => undefined);
    return reader ?? turn;
  };
  /** Replays from the cursor until it has to pause (the promise to wait for) or has caught up. */
  const step = (): Promise<void> | undefined => {
    for (;;) {
      const { entries, truncated, hasMore } = log.page(cursor.position, REPLAY_PAGE, sessionId);
      if (truncated || stale) listener({ type: 'truncated' });
      stale = false;
      for (const entry of entries) {
        if (!cursor.advance(entry)) continue;
        listener({ type: 'entry', entry });
        if (cursor.position >= head) reportCaughtUp();
        const paused = pause();
        if (paused) return paused;
      }
      if (!hasMore) {
        replaying = false;
        // For a replay that never got to `head`: another session's entry, or dropped meanwhile.
        reportCaughtUp();
        onLive?.();
        return undefined;
      }
    }
  };
  const resume = async (paused: Promise<void>) => {
    for (let next: Promise<void> | undefined = paused; next;) {
      await next;
      if (stopped) return;
      // Reads again from the cursor: the log may have changed meanwhile.
      next = step();
    }
  };

  let paused: Promise<void> | undefined;
  try {
    // Until the first pause, an error belongs to the caller of `watch`.
    paused = step();
  } catch (error) {
    stop();
    throw error;
  }
  if (paused) {
    resume(paused).catch((error: unknown) => {
      // Ended meanwhile, perhaps by a live event's error, which `onError` already has.
      if (stopped) return;
      stop();
      onError?.(error);
    });
  }
  return stop;
}

export interface Until {
  since: number | null;
  sessionId: number | null | undefined;
  /** Ends the follow, which then rejects with the signal's reason. */
  signal: AbortSignal;
  /** The ms left from now, asked whenever the timer starts. */
  timeLeft: () => number;
  /**
   * When the timer first starts: `at once`, or once the follow has `caught up` (see
   * `FollowOptions.onCaughtUp`), so a short time isn't used up by a paced replay.
   */
  startTimer: 'at once' | 'caught up';
}

/** `done` ends the follow, `rearm` starts the timer again with the time left then. */
export type UntilStep = 'done' | 'rearm' | undefined;

/**
 * {@link followLog} until `onEvent` says `done`, the time runs out (`timeout`) or the signal
 * aborts. Nothing is listening or running any more once it has settled.
 *
 * Time that runs out while the replay is paused ends the follow only once the replay is over, so
 * `onEvent` has had every entry recorded before that. It may also get entries recorded after it:
 * an `onEvent` that minds says `done` to them.
 */
export function followUntil(
  deps: FollowDeps & { clock: Pick<Clock, 'sleep'> },
  { since, sessionId, signal, timeLeft, startTimer }: Until,
  onEvent: (event: WatchEvent) => UntilStep,
): Promise<'done' | 'timeout'> {
  if (signal.aborted) return Promise.reject(abortReason(signal));
  return new Promise((resolve, reject) => {
    let done = false;
    let live = false;
    /** The time ran out during the replay. */
    let expired = false;
    let timer: AbortController | undefined;
    let stop: (() => void) | undefined;
    const finish = () => {
      done = true;
      stop?.();
      timer?.abort();
      signal.removeEventListener('abort', onAbort);
    };
    const succeed = (how: 'done' | 'timeout') => {
      if (done) return;
      finish();
      resolve(how);
    };
    const fail = (error: unknown) => {
      if (done) return;
      finish();
      reject(toError(error));
    };
    const onAbort = () => fail(abortReason(signal));
    const arm = () => {
      if (done) return;
      timer?.abort();
      const own = new AbortController();
      timer = own;
      expired = false;
      deps.clock.sleep(Math.max(0, timeLeft()), own.signal).then(
        () => {
          if (timer !== own) return;
          if (live) succeed('timeout');
          else expired = true;
        },
        () => {
          // Re-armed, or ended before the time ran out.
        },
      );
    };
    signal.addEventListener('abort', onAbort, { once: true });
    if (startTimer === 'at once') arm();
    try {
      // `onEvent` may say `done` before `followLog` returns, when `stop` is not set yet: the check
      // after the call covers that.
      stop = followLog(
        deps,
        { since, sessionId },
        (event) => {
          if (done) return;
          const step = onEvent(event);
          if (step === 'done') succeed('done');
          else if (step === 'rearm') arm();
        },
        {
          onCaughtUp: startTimer === 'caught up' ? arm : undefined,
          onLive: () => {
            live = true;
            if (expired) succeed('timeout');
          },
          onError: fail,
        },
      );
      if (done) stop();
    } catch (error) {
      fail(error);
    }
  });
}
