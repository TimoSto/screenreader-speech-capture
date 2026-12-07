import { CAPTURE_DEFAULTS } from './capture-defaults.js';
import { duration } from './duration.js';
import { silenceFailure, SpeechTimeoutError } from './errors.js';
import type { SpeechEntry } from './speech-entry.js';

// The timing rules of `waitForSilence` and `record` (docs/usage/client-api.md). Times are readings
// of the `Clock` the service passes in, in ms.

/** How long a wait for silence or a recording waits, in ms. */
export interface SilenceTiming {
  /** Speech counts as paused after this long without new speech. */
  readonly quietFor: number;
  /** The longest the wait lasts. */
  readonly timeout: number;
  /** How long the first speech may take; `undefined`: silence is counted from the call. */
  readonly firstWithin: number | undefined;
}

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
  #heard = false;
  readonly #start: number;
  readonly #timing: SilenceTiming;
  readonly #end: number;

  constructor(start: number, timing: SilenceTiming) {
    this.#start = start;
    this.#timing = timing;
    this.#end = start + timing.timeout;
    this.#lastSpeech = timing.firstWithin === undefined ? start : undefined;
  }

  onSpeech(at: number): void {
    this.#lastSpeech = at;
    this.#heard = true;
  }

  /** When the wait ends unless more speech comes. */
  deadline(): number {
    const due =
      this.#lastSpeech === undefined
        ? this.#start + this.#timing.firstWithin!
        : this.#lastSpeech + this.#timing.quietFor;
    return Math.min(due, this.#end);
  }

  /** Whether the time is up at `at`, whatever was said. */
  ended(at: number): boolean {
    return at >= this.#end;
  }

  /**
   * Whether the speech paused in time, and whether any came. Judged from when speech came, not
   * from the time now: timers may fire a little early. Nothing spoken at all is silence, whatever
   * `firstWithin` was.
   */
  result(): { silent: boolean; spoken: boolean } {
    const silent =
      this.#lastSpeech === undefined || this.#lastSpeech + this.#timing.quietFor <= this.#end;
    return { silent, spoken: this.#heard };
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
  /** The last speech seen, oldest first. */
  seen: SpeechEntry[];
}

export type SilenceVerdict =
  { status: 'silent' } | { status: 'no-speech' } | { status: 'failed'; error: SpeechTimeoutError };

/**
 * The result of `waitForSilence`. `restarted`: the bridge restarted after `from` (only asked when
 * `settled.truncated`); `sinceGiven`: the caller passed `since`.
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
  // Besides a restart, only a `since` of the caller can reach back to dropped speech: without one,
  // the truncation is only the gap a scoped clear leaves behind.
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
