import {
  quietDeadline,
  quietEnd,
  type QuietTiming,
} from '@screenreader-speech-capture/shared/rules';
import { CAPTURE_DEFAULTS } from './capture-defaults.js';
import { duration } from './duration.js';
import { silenceFailure, SpeechTimeoutError } from './errors.js';
import type { SpeechEntry } from './speech-entry.js';

// The timing rules of `waitForSilence` and `record` (docs/usage/client-api.md). Times are readings
// of the `Clock` the service passes in, in ms.

/** How long a wait for silence or a recording waits, in ms. */
export type SilenceTiming = QuietTiming;

/**
 * The timing of `waitForSilence`: `firstWithin` defaults only with a `since`, and the timeout to
 * at least `firstWithin + quietFor`. Throws a `RangeError` for a time that isn't one.
 */
export function resolveSilenceTiming(options: {
  quietFor?: number | undefined;
  timeout?: number | undefined;
  firstWithin?: number | undefined;
  since?: number | undefined;
}): SilenceTiming {
  const quietFor = duration('quietFor', options.quietFor ?? CAPTURE_DEFAULTS.quietFor);
  let firstWithin =
    options.firstWithin ?? (options.since === undefined ? undefined : CAPTURE_DEFAULTS.firstWithin);
  if (firstWithin !== undefined) firstWithin = duration('firstWithin', firstWithin);
  const timeout = duration(
    'timeout',
    options.timeout ??
      Math.max(CAPTURE_DEFAULTS.timeout, firstWithin === undefined ? 0 : firstWithin + quietFor),
  );
  return { quietFor, timeout, firstWithin };
}

/** The timing of `record`: every time has its own default. */
export function resolveRecordTiming(options: {
  quietFor?: number | undefined;
  timeout?: number | undefined;
  firstWithin?: number | undefined;
}): SilenceTiming & { readonly firstWithin: number } {
  const quietFor = duration('quietFor', options.quietFor ?? CAPTURE_DEFAULTS.quietFor);
  const timeout = duration('timeout', options.timeout ?? CAPTURE_DEFAULTS.timeout);
  const firstWithin = duration('firstWithin', options.firstWithin ?? CAPTURE_DEFAULTS.firstWithin);
  return { quietFor, timeout, firstWithin };
}

/**
 * Times a wait for silence that started at `start`: without `firstWithin`, silence is counted from
 * the start (speech may have arrived just before it); with it, the first speech may take that long
 * and silence is counted from there.
 */
export class SilenceWindow {
  #lastSpeech: number | undefined;
  readonly #start: number;
  readonly #timing: SilenceTiming;

  constructor(start: number, timing: SilenceTiming) {
    this.#start = start;
    this.#timing = timing;
  }

  onSpeech(at: number): void {
    this.#lastSpeech = at;
  }

  /** When the wait ends unless more speech comes. */
  deadline(): number {
    return quietDeadline(this.#start, this.#timing, this.#lastSpeech);
  }

  /** Whether the time is up at `at`, whatever was said. */
  ended(at: number): boolean {
    return at >= this.#start + this.#timing.timeout;
  }

  /**
   * Whether the speech paused in time, and whether any came. Nothing spoken at all is silence,
   * whatever `firstWithin` was.
   */
  result(): { silent: boolean; spoken: boolean } {
    const silent = quietEnd(this.#start, this.#timing, this.#lastSpeech) !== 'timeout';
    return { silent, spoken: this.#lastSpeech !== undefined };
  }
}

/** What a wait for silence found out, before the verdict. */
export interface SettledSilence {
  /** The speech paused for `quietFor` before the timeout, or none came at all. */
  silent: boolean;
  /**
   * Speech actually arrived. Without `firstWithin` this is `false` when nothing was said, though
   * the silence is counted from the call as if speech had ended there.
   */
  spoken: boolean;
  /** Some speech after `from` is gone (a full buffer, a scoped clear, a restart). */
  truncated: boolean;
  /** The last speech seen, oldest first; for a recording, all of it. */
  seen: SpeechEntry[];
}

export type SilenceVerdict =
  { status: 'silent' } | { status: 'no-speech' } | { status: 'failed'; error: SpeechTimeoutError };

/**
 * The result of `waitForSilence`. `restarted`: the speech after `from` is another run's than
 * `from`; `sinceGiven`: the caller passed `since`.
 */
export function silenceVerdict({
  timing,
  from,
  sinceGiven,
  restarted,
  settled,
}: {
  timing: SilenceTiming;
  from: number;
  sinceGiven: boolean;
  restarted: boolean;
  settled: SettledSilence;
}): SilenceVerdict {
  const { quietFor, timeout, firstWithin } = timing;
  // Only an explicit `since` can reach back to dropped speech. Without one, and without a
  // restart, a gap can come from a scoped clear on a bridge before API 1.43.
  const gap = restarted || (sinceGiven && settled.truncated);
  if (!settled.silent) {
    return failed(silenceFailure(quietFor, timeout), settled.seen, { truncated: gap });
  }
  if (restarted) {
    return failed(
      `Can't tell what was said since seq ${from}: the bridge restarted`,
      settled.seen,
      { truncated: true, hint: null },
    );
  }
  if (firstWithin === undefined || settled.spoken) return { status: 'silent' };
  // Nothing seen. "No speech" needs all of `firstWithin`, and nothing that was dropped.
  if (gap) return failed(`No speech left to see within ${timeout} ms`, [], { truncated: true });
  if (timeout < firstWithin) {
    return failed(
      `No speech seen within ${timeout} ms, less than the ${firstWithin} ms the first speech ` +
        'may take',
      [],
    );
  }
  return { status: 'no-speech' };
}

function failed(...args: ConstructorParameters<typeof SpeechTimeoutError>): SilenceVerdict {
  return { status: 'failed', error: new SpeechTimeoutError(...args) };
}
