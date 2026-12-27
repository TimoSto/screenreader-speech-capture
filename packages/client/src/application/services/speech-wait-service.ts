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
import { answersFromAnotherRun, type SpeechPosition } from '../../domain/speech-position.js';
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

/** Most entries a timeout error holds (the last ones seen), the same limit as the bridge's. */
const MAX_SEEN = API_LIMITS.wait.seen;

function remember(seen: SpeechEntry[], entries: SpeechEntry[]): void {
  seen.push(...entries);
  if (seen.length > MAX_SEEN) seen.splice(0, seen.length - MAX_SEEN);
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
    const { silent, end } = await this.#settle(start, timing, signal);
    // Only up to `end`: later speech came after the verdict and is left for the next wait.
    const read = await this.#deps.reader.fetchSince(start, {
      signal,
      enough: (entries) => (entries.at(-1)?.seq ?? start) >= end,
    });
    const { truncated } = read;
    const entries = read.entries.filter((entry) => entry.seq <= end);
    const speech = entries.filter(isSpeech);
    // The error carries the whole recording, not only the last entries seen: the caller judges it.
    if (!silent) {
      throw new SpeechTimeoutError(silenceFailure(timing.quietFor, timing.timeout), speech, {
        truncated,
      });
    }
    // Also when nothing was said, the cursor moves past what was there before the recording.
    await this.#consume(cursor, end, signal);
    return { result, ...spokenIn(speech), truncated };
  }

  /**
   * Follows the speech after `since` until the {@link SilenceWindow} ends: nothing was spoken for
   * `quietFor` ms, no first speech came within `firstWithin`, or `timeout` passed.
   *
   * A quiet live feed proves nothing: it is also quiet when the bridge is gone. So the buffer is
   * read before the verdict, and rejects the call if it can't be. Speech found only there counts
   * from that read. `end`: the last `seq` the verdict is based on.
   */
  async #settle(
    since: number,
    timing: SilenceTiming,
    signal: AbortSignal | undefined,
  ): Promise<SettledSilence & { wentBack: boolean; end: number }> {
    const { clock } = this.#deps;
    const window = new SilenceWindow(clock.now(), timing);
    const seen: SpeechEntry[] = [];
    let last = since;
    let truncated = false;
    // An entry that isn't after `since`: the bridge never handed `since` out, it is another run.
    let wentBack = false;
    const left = () => window.deadline() - clock.now();
    for (;;) {
      const ms = left();
      if (ms > 0) {
        await followSpeech(
          this.#deps,
          { since: last, signal },
          ms,
          (entry, timer) => {
            last = entry.seq;
            wentBack ||= answersFromAnotherRun(since, [entry]);
            if (!isSpeech(entry)) return undefined;
            remember(seen, [entry]);
            window.onSpeech(clock.now());
            timer.set(left());
            return undefined;
          },
          () => (truncated = true),
        );
      }
      const page = await this.#deps.reader.fetchSince(last, { signal });
      truncated ||= page.truncated;
      wentBack ||= answersFromAnotherRun(since, page.entries);
      last = page.entries.at(-1)?.seq ?? last;
      const missed = page.entries.filter(isSpeech);
      // Dropped entries count as speech, but only with newer ones left to read past: after a
      // scoped clear the bridge can keep saying `truncated` about an empty read.
      if (missed.length === 0 && !(page.truncated && page.entries.length > 0)) break;
      remember(seen, missed);
      const now = clock.now();
      window.onSpeech(now);
      if (window.ended(now)) break;
    }
    return { ...window.result(), truncated, seen, wentBack, end: last };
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
