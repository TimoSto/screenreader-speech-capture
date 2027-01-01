import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import { MATCH_TIMEOUT_MS } from '../../domain/wait-defaults.js';
import { duration } from '../../domain/duration.js';
import { silenceFailure, SpeechTimeoutError } from '../../domain/errors.js';
import type { SessionRef } from '../../domain/session.js';
import type { CursorUpdate, SpeechCursor } from '../../domain/speech-cursor.js';
import { describePattern } from '../../domain/say-pattern.js';
import { isSpeech, spokenIn, type SpeechEntry } from '../../domain/speech-entry.js';
import {
  resolveRecordTiming,
  resolveSilenceTiming,
  silenceVerdict,
  SilenceWindow,
  type SettledSilence,
  type SilenceTiming,
} from '../../domain/silence-window.js';
import {
  answersFromAnotherRun,
  SeqTrail,
  type SpeechPosition,
} from '../../domain/speech-position.js';
import { advanceSequence, toMatcher, type SpeechMatch } from '../../domain/text-match.js';
import type {
  Recording,
  RecordOptions,
  SilenceOptions,
  SilenceResult,
  SpeechWaits,
  WaitOptions,
} from '../ports/in/speech-capture.js';
import type { BridgeApi } from '../ports/out/bridge-api.js';
import type { Clock } from '../ports/out/clock.js';
import { followSpeech } from './follow-speech.js';
import type { SpeechReader } from './speech-reader.js';

interface SpeechWaitServiceDeps {
  api: BridgeApi;
  clock: Clock;
  cursor: SpeechCursor;
  reader: SpeechReader;
}

/** Most entries a wait's timeout error holds (the last ones seen), the same limit as the bridge's. */
const MAX_SEEN = API_LIMITS.wait.seen;

/** Adds `entries` to `seen`, which keeps the last `max`. */
function remember(seen: SpeechEntry[], entries: SpeechEntry[], max: number = MAX_SEEN): void {
  // One by one: a read can hold more entries than a call takes arguments.
  for (const entry of entries.slice(-max)) seen.push(entry);
  if (seen.length > max) seen.splice(0, seen.length - max);
}

/** The waits and recordings: they read the buffer, follow the live feed and move the cursor. */
export class SpeechWaitService implements SpeechWaits {
  readonly #deps: SpeechWaitServiceDeps;

  constructor(deps: SpeechWaitServiceDeps) {
    this.#deps = deps;
  }

  /**
   * Where a wait starts, taken when it is called (before any `await`): its `since` (the cursor
   * unless given) and how it moves the cursor. Call order decides, not when the wait
   * gets to read.
   */
  #start(options: WaitOptions): { options: WaitOptions; cursor: CursorUpdate } {
    return {
      options: { ...options, since: options.since ?? this.#deps.cursor.seq },
      cursor: this.#deps.cursor.track(),
    };
  }

  /**
   * Moves the cursor to what an operation consumed. Below where the cursor was, a read from there
   * tells whether it is from another run: then it moves back, so that speech isn't matched again.
   */
  async #consume(cursor: CursorUpdate, end: number, signal: AbortSignal | undefined) {
    const doubtful = cursor.doubtful(end);
    if (doubtful !== undefined) {
      const { entries } = await this.#deps.reader.fetchSince(doubtful, {
        signal,
        batchSize: 1,
        enough: () => true,
      });
      if (answersFromAnotherRun(doubtful, entries)) cursor.rewind(doubtful);
    }
    cursor.advance(end);
  }

  async waitForOutput(match: SpeechMatch, options: WaitOptions = {}): Promise<SpeechEntry> {
    const test = toMatcher(match, options);
    const start = this.#start(options);
    const entry = await this.#search(
      start,
      (entries) => entries.find(test),
      `No speech matched ${describe(match)}`,
    );
    await this.#consume(start.cursor, entry.seq, options.signal);
    return entry;
  }

  async waitForSequence(
    matches: readonly SpeechMatch[],
    options: WaitOptions = {},
  ): Promise<SpeechEntry[]> {
    if (matches.length === 0) throw new TypeError('waitForSequence needs at least one match');
    const matchers = matches.map((m) => toMatcher(m, options));
    const start = this.#start(options);
    let found: SpeechEntry[] = [];
    const result = await this.#search(
      start,
      (entries) => {
        found = advanceSequence(matchers, found, entries);
        return found.length === matchers.length ? found : undefined;
      },
      () =>
        `Only ${found.length} of ${matches.length} matches occurred in order ` +
        `(next: ${describe(matches[found.length]!)})`,
    );
    await this.#consume(start.cursor, result.at(-1)!.seq, options.signal);
    return result;
  }

  async waitForSilence(options: SilenceOptions = {}): Promise<SilenceResult> {
    const timing = resolveSilenceTiming(options);
    const { since, signal } = options;
    const from: SpeechPosition =
      since === undefined ? await this.#deps.reader.end(signal) : { seq: since };
    const settled = await this.#settle(from.seq, timing, signal);
    // Did the bridge restart? Without a caller's since, a scoped clear can also leave a gap
    // on a bridge before API 1.43, where the starting position comes from the remaining entries.
    const restarted =
      settled.wentBack || (settled.truncated && (await this.#deps.reader.restarted(from, signal)));
    const verdict = silenceVerdict({
      timing,
      from: from.seq,
      sinceGiven: since !== undefined,
      restarted,
      settled,
    });
    if (verdict.status === 'failed') throw verdict.error;
    return { status: verdict.status };
  }

  async record<T>(fn: () => T | Promise<T>, options: RecordOptions = {}): Promise<Recording<T>> {
    // Checked before `fn` runs: it may act on the page.
    const timing = resolveRecordTiming(options);
    const { signal } = options;
    signal?.throwIfAborted();
    const cursor = this.#deps.cursor.track();
    const start = (await this.#deps.reader.end(signal)).seq;
    // The caller may have given up while the start was read.
    signal?.throwIfAborted();
    const result = await fn();
    // Followed from `start`, so speech spoken while `fn` ran counts as the first speech too.
    // All of it is kept as it is received, not read again at the end: a clear or a full buffer can
    // have removed it from the bridge by then.
    const { silent, end, truncated, seen } = await this.#settle(start, timing, signal, {
      whole: true,
    });
    // The error carries the whole recording, not only the last entries seen: the caller judges it.
    if (!silent) {
      throw new SpeechTimeoutError(silenceFailure(timing.quietFor, timing.timeout), seen, {
        truncated,
      });
    }
    // Also when nothing was said, the cursor moves past what was there before the recording.
    await this.#consume(cursor, end, signal);
    return { result, ...spokenIn(seen), truncated };
  }

  /**
   * Follows the speech after `since` until the {@link SilenceWindow} ends: nothing was spoken for
   * `quietFor` ms, no first speech came within `firstWithin`, or `timeout` passed.
   *
   * A quiet live feed proves nothing: it is also quiet when the bridge is gone. So the buffer is
   * read before the verdict, and rejects the call if it can't be. Speech found only there counts
   * from that read. `end`: the last `seq` the verdict is based on. `seen` holds the last
   * {@link MAX_SEEN} speech entries up to there.
   *
   * `whole`, for a recording: `seen` holds all of them, and `truncated` also tells of entries that
   * were cleared before they were received. Bridges before API 1.43 don't tell.
   */
  async #settle(
    since: number,
    timing: SilenceTiming,
    signal: AbortSignal | undefined,
    { whole = false }: { whole?: boolean } = {},
  ): Promise<SettledSilence & { wentBack: boolean; end: number }> {
    const { clock } = this.#deps;
    const window = new SilenceWindow(clock.now(), timing);
    const seen: SpeechEntry[] = [];
    const keep = whole ? Infinity : MAX_SEEN;
    const trail = new SeqTrail(since);
    let headSeq: number | undefined;
    let truncated = false;
    // An entry that isn't after `since`: the bridge never handed `since` out, it is another run.
    let wentBack = false;
    const left = () => window.deadline() - clock.now();
    for (;;) {
      const ms = left();
      if (ms > 0) {
        await followSpeech(
          this.#deps,
          { since: trail.last, signal },
          ms,
          (entry, timer) => {
            trail.add(entry.seq);
            wentBack ||= answersFromAnotherRun(since, [entry]);
            if (!isSpeech(entry)) return undefined;
            remember(seen, [entry], keep);
            window.onSpeech(clock.now());
            timer.set(left());
            return undefined;
          },
          () => (truncated = true),
        );
      }
      // Before the read: what is said after it is not missing, only later.
      if (whole) ({ headSeq } = (await this.#deps.api.status({ signal })).buffer);
      const page = await this.#deps.reader.fetchSince(trail.last, { signal });
      for (const { seq } of page.entries) trail.add(seq);
      if (headSeq !== undefined) trail.expectUpTo(headSeq);
      truncated ||= page.truncated;
      wentBack ||= answersFromAnotherRun(since, page.entries);
      const missed = page.entries.filter(isSpeech);
      // Dropped entries count as speech, but only with newer ones left to read past: after a
      // scoped clear the bridge can keep saying `truncated` about an empty read.
      if (missed.length === 0 && !(page.truncated && page.entries.length > 0)) break;
      remember(seen, missed, keep);
      const now = clock.now();
      window.onSpeech(now);
      if (window.ended(now)) break;
    }
    // Without `headSeq`, `since` may lie before entries that were cleared long ago.
    if (headSeq !== undefined) truncated ||= trail.gap;
    return { ...window.result(), truncated, seen, wentBack, end: trail.last };
  }

  /**
   * The session id a wait is limited to. `'current'` becomes the session that is current now, and
   * the wait stays on it even if another session starts meanwhile. `'active'` works the same, but
   * means no limit when no session is current.
   */
  async #resolveSession(
    ref: SessionRef | undefined,
    signal: AbortSignal | undefined,
  ): Promise<number | undefined> {
    if (ref !== 'current' && ref !== 'active') return ref;
    if (ref === 'current') return this.#deps.api.currentSessionId({ signal });
    return (await this.#deps.api.status({ signal })).session.current?.id;
  }

  /**
   * Searches the entries after the cursor (or `options.since`) until `step` returns a result: first
   * the buffer, then the live feed. Rejects with {@link SpeechTimeoutError} (with the speech seen)
   * after `options.timeout`, but only once a read of the buffer made after that time found no
   * match; if that read fails, rejects with its error.
   */
  async #search<T>(
    { options, cursor }: { options: WaitOptions; cursor: CursorUpdate },
    step: (entries: SpeechEntry[]) => T | undefined,
    failure: string | (() => string),
  ): Promise<T> {
    const { clock } = this.#deps;
    const timeout = duration('timeout', options.timeout ?? MATCH_TIMEOUT_MS);
    const deadline = clock.now() + timeout;
    const since = options.since ?? this.#deps.cursor.seq;
    const { signal } = options;
    signal?.throwIfAborted();
    const session = await this.#resolveSession(options.session, signal);
    const seen: SpeechEntry[] = [];
    let last = since;
    // Speech dropped from the bridge's full buffer before it was read: the match may have been
    // among it. Only a failure says so; a match found anyway is a match.
    let truncated = false;
    const consume = (entries: SpeechEntry[]) => {
      // Here, not on a match: a wait that times out mustn't keep a cursor from another run either.
      if (answersFromAnotherRun(since, entries)) cursor.rewind(since);
      last = entries.at(-1)?.seq ?? last;
      remember(seen, entries.filter(isSpeech));
      return step(entries);
    };
    const read = async () => {
      const buffered = await this.#deps.reader.fetchSince(last, { session, signal });
      truncated ||= buffered.truncated;
      return consume(buffered.entries);
    };
    // Speech that is already there is found without opening the live feed.
    const readAt = clock.now();
    let result = await read();
    // Only a read that started when the time was up shows that the match wasn't said.
    if (result === undefined && readAt < deadline) {
      const left = deadline - clock.now();
      if (left > 0) {
        result = await followSpeech(
          this.#deps,
          { since: last, session, signal },
          left,
          (entry) => consume([entry]),
          () => (truncated = true),
        );
      }
      result ??= await read();
    }
    if (result !== undefined) return result;
    const message = typeof failure === 'string' ? failure : failure();
    throw new SpeechTimeoutError(`${message} within ${timeout} ms`, seen, { truncated });
  }
}

function describe(match: SpeechMatch): string {
  return typeof match === 'function' ? 'the predicate' : describePattern(match);
}
