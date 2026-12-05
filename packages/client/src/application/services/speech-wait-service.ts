import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import { CAPTURE_DEFAULTS } from '../../domain/capture-defaults.js';
import { MATCH_TIMEOUT_MS } from '../../domain/wait-defaults.js';
import { duration } from '../../domain/duration.js';
import { noCurrentSession, SpeechTimeoutError } from '../../domain/errors.js';
import type { SessionRef } from '../../domain/session.js';
import type { SpeechCursor } from '../../domain/speech-cursor.js';
import { isSpeech, speechText, type SpeechEntry } from '../../domain/speech-entry.js';
import type { SpeechPosition } from '../../domain/speech-position.js';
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
import { silenceFailure } from './silence.js';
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
   * unless given) and how it moves the cursor afterwards. Call order decides, not when the wait
   * gets to read.
   */
  #start(options: WaitOptions): { options: WaitOptions; advance: (seq: number) => void } {
    return {
      options: { ...options, since: options.since ?? this.#deps.cursor.seq },
      advance: this.#deps.cursor.track(),
    };
  }

  async waitForOutput(match: SpeechMatch, options: WaitOptions = {}): Promise<SpeechEntry> {
    const test = toMatcher(match, options);
    const start = this.#start(options);
    const entry = await this.#search(
      start.options,
      (entries) => entries.find(test),
      `No speech matched ${describe(match)}`,
    );
    start.advance(entry.seq);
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
      start.options,
      (entries) => {
        found = advanceSequence(matchers, found, entries);
        return found.length === matchers.length ? found : undefined;
      },
      () =>
        `Only ${found.length} of ${matches.length} matches occurred in order ` +
        `(next: ${describe(matches[found.length]!)})`,
    );
    start.advance(result.at(-1)!.seq);
    return result;
  }

  async waitForSilence(options: SilenceOptions = {}): Promise<SilenceResult> {
    const { since } = options;
    const quietFor = duration('quietFor', options.quietFor ?? CAPTURE_DEFAULTS.quietFor);
    let firstWithin =
      options.firstWithin ?? (since === undefined ? undefined : CAPTURE_DEFAULTS.firstWithin);
    if (firstWithin !== undefined) firstWithin = duration('firstWithin', firstWithin);
    const timeout = duration(
      'timeout',
      options.timeout ??
        Math.max(CAPTURE_DEFAULTS.timeout, firstWithin === undefined ? 0 : firstWithin + quietFor),
    );
    const { signal } = options;
    const from: SpeechPosition =
      since === undefined ? await this.#deps.reader.end(signal) : { seq: since };
    const settled = await this.#settle({
      signal,
      since: from.seq,
      quietFor,
      timeout,
      ...(firstWithin === undefined ? {} : { firstWithin }),
    });
    // Something is missing: a restart, or only the gap a scoped clear leaves behind?
    const restarted = settled.truncated && (await this.#deps.reader.restarted(from, signal));
    // Besides a restart, only a `since` of the caller can reach back to dropped speech.
    const gap = restarted || (since !== undefined && settled.truncated);
    if (!settled.silent) {
      throw new SpeechTimeoutError(silenceFailure(quietFor, timeout), settled.seen, {
        truncated: gap,
      });
    }
    if (restarted) {
      throw new SpeechTimeoutError(
        `Can't tell what was said since seq ${from.seq}: the bridge restarted`,
        settled.seen,
        { truncated: true, hint: null },
      );
    }
    if (firstWithin === undefined || settled.spoken) return { status: 'silent' };
    // Nothing seen. "No speech" needs all of `firstWithin`, and nothing that was dropped.
    if (gap)
      throw new SpeechTimeoutError(`No speech left to see within ${timeout} ms`, [], {
        truncated: true,
      });
    if (timeout < firstWithin) {
      throw new SpeechTimeoutError(
        `No speech seen within ${timeout} ms, less than the ${firstWithin} ms the first speech ` +
          'may take',
        [],
      );
    }
    return { status: 'no-speech' };
  }

  async record<T>(fn: () => T | Promise<T>, options: RecordOptions = {}): Promise<Recording<T>> {
    // Checked before `fn` runs: it may act on the page.
    const quietFor = duration('quietFor', options.quietFor ?? CAPTURE_DEFAULTS.quietFor);
    const timeout = duration('timeout', options.timeout ?? CAPTURE_DEFAULTS.timeout);
    const firstWithin = duration(
      'firstWithin',
      options.firstWithin ?? CAPTURE_DEFAULTS.firstWithin,
    );
    const { signal } = options;
    signal?.throwIfAborted();
    const advance = this.#deps.cursor.track();
    const start = (await this.#deps.reader.end(signal)).seq;
    // The caller may have given up while the start was read.
    signal?.throwIfAborted();
    const result = await fn();
    // Followed from `start`, so speech spoken while `fn` ran counts as the first speech too.
    const { silent } = await this.#settle({
      since: start,
      quietFor,
      timeout,
      firstWithin,
      signal,
    });
    const { entries, truncated } = await this.#deps.reader.fetchSince(start, { signal });
    const speech = entries.filter(isSpeech);
    // The error carries the whole recording, not only the last entries seen: the caller judges it.
    if (!silent)
      throw new SpeechTimeoutError(silenceFailure(quietFor, timeout), speech, { truncated });
    // Also when nothing was said, the cursor moves past what was there before the recording.
    advance(entries.at(-1)?.seq ?? start);
    return { result, entries: speech, text: speechText(speech), truncated };
  }

  /**
   * Follows the speech after `since` until nothing was spoken for `quietFor` ms. Without
   * `firstWithin`, silence is counted from the call. With it, the first speech (also replayed
   * entries after `since`) may take up to `firstWithin` ms, and silence is counted from there; if
   * none comes in that time, it is silent. Not silent: speech went on until `timeout`.
   *
   * A quiet live feed proves nothing: it is also quiet when the bridge is gone. So the buffer is
   * read before the verdict, and rejects the call if it can't be. Speech found only there counts
   * from that read.
   */
  async #settle(options: {
    since: number;
    quietFor: number;
    timeout: number;
    firstWithin?: number;
    signal?: AbortSignal | undefined;
  }): Promise<{ silent: boolean; spoken: boolean; truncated: boolean; seen: SpeechEntry[] }> {
    const { clock } = this.#deps;
    const { since, quietFor, timeout, firstWithin, signal } = options;
    const start = clock.now();
    // Speech may have arrived just before the call, so silence is counted from the call.
    let lastSpeech = firstWithin === undefined ? start : undefined;
    const deadline = start + timeout;
    const seen: SpeechEntry[] = [];
    let last = since;
    let truncated = false;
    const end = () => (lastSpeech === undefined ? start + firstWithin! : lastSpeech + quietFor);
    const left = () => Math.min(end(), deadline) - clock.now();
    for (;;) {
      const ms = left();
      if (ms > 0) {
        await followSpeech(
          this.#deps,
          { since: last, signal },
          ms,
          (entry, timer) => {
            last = entry.seq;
            if (!isSpeech(entry)) return undefined;
            remember(seen, [entry]);
            lastSpeech = clock.now();
            timer.set(left());
            return undefined;
          },
          () => (truncated = true),
        );
      }
      const page = await this.#deps.reader.fetchSince(last, { signal });
      truncated ||= page.truncated;
      last = page.entries.at(-1)?.seq ?? last;
      const missed = page.entries.filter(isSpeech);
      // Dropped entries count as speech, but only with newer ones left to read past: after a
      // scoped clear the bridge can keep saying `truncated` about an empty read.
      if (missed.length === 0 && !(page.truncated && page.entries.length > 0)) break;
      remember(seen, missed);
      lastSpeech = clock.now();
      if (lastSpeech >= deadline) break;
    }
    // The timer ran out at the earlier of the two; timers may fire a little early, so don't
    // compare with `now()`. Nothing spoken at all is silence, whatever `firstWithin` was.
    const silent = lastSpeech === undefined || lastSpeech + quietFor <= deadline;
    return { silent, spoken: lastSpeech !== undefined, truncated, seen };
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
    const { current } = (await this.#deps.api.status({ signal })).session;
    if (ref === 'active') return current?.id;
    // The same error the bridge answers a `session=current` read with.
    if (!current) throw noCurrentSession();
    return current.id;
  }

  /**
   * Searches the entries after the cursor (or `options.since`) until `step` returns a result: first
   * the buffer, then the live feed. Rejects with {@link SpeechTimeoutError} (with the speech seen)
   * after `options.timeout`, but only once a read of the buffer made after that time found no
   * match; if that read fails, rejects with its error.
   */
  async #search<T>(
    options: WaitOptions,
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
  if (typeof match === 'string') return JSON.stringify(match);
  if (match instanceof RegExp) return String(match);
  return 'the predicate';
}
