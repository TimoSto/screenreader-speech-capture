import type { SpeechEntry } from './speech-entry.js';

// The timing rules of an input capture (docs/usage/native-input.md#capturing-the-speech-an-input-causes).
// Times are in ms since the epoch.

/**
 * How a capture ended: the speech paused (`silent`), none came (`no-speech`), or it didn't pause
 * in time (`timeout`).
 */
export type CaptureEnd = 'silent' | 'no-speech' | 'timeout';

export interface CaptureTiming {
  /** Speech counts as paused after this long without new speech. */
  readonly quietForMs: number;
  /** How long the first speech may take. */
  readonly firstWithinMs: number;
  /** The longest a capture lasts. */
  readonly timeoutMs: number;
}

/**
 * Collects the speech an input causes, from when it was sent until the speech pauses, none comes at
 * all, or time runs out.
 */
export class CaptureWindow {
  readonly #entries: SpeechEntry[] = [];
  #omitted = 0;
  #lastSpeechAt: number | undefined;
  readonly #sentAt: number;
  readonly #timing: CaptureTiming;
  readonly #maxEntries: number;
  readonly #end: number;

  /** @param maxEntries The first entries kept; later ones are only counted. */
  constructor(sentAt: number, timing: CaptureTiming, maxEntries: number) {
    this.#sentAt = sentAt;
    this.#timing = timing;
    this.#maxEntries = maxEntries;
    this.#end = sentAt + timing.timeoutMs;
  }

  onSpeech(entry: SpeechEntry): void {
    this.#lastSpeechAt = entry.receivedAt.getTime();
    if (this.#entries.length < this.#maxEntries) this.#entries.push(entry);
    else this.#omitted++;
  }

  /** When the capture ends unless more speech comes. */
  deadline(): number {
    const { firstWithinMs, quietForMs } = this.#timing;
    const due =
      this.#lastSpeechAt === undefined
        ? this.#sentAt + firstWithinMs
        : this.#lastSpeechAt + quietForMs;
    return Math.min(due, this.#end);
  }

  /**
   * What the capture holds once its deadline has passed. The status comes from the entries' times,
   * not from the time now: timers may fire a little early.
   */
  result(): { status: CaptureEnd; entries: SpeechEntry[]; omitted: number } {
    const status =
      this.#lastSpeechAt === undefined
        ? 'no-speech'
        : this.#lastSpeechAt + this.#timing.quietForMs <= this.#end
          ? 'silent'
          : 'timeout';
    return { status, entries: this.#entries, omitted: this.#omitted };
  }
}

export interface SettleTiming {
  readonly settleMs: number;
  readonly timeoutMs: number;
}

/**
 * The wait before an input until the newest speech is `settleMs` old, at most `timeoutMs`: after
 * that the input is sent anyway, and the trailing speech shows in the capture.
 */
export class SettleWindow {
  #lastSpeechAt: number | undefined;
  readonly #start: number;
  readonly #timing: SettleTiming;

  /** @param lastSpeechAt When the newest speech so far was received, if there was any. */
  constructor(start: number, timing: SettleTiming, lastSpeechAt: number | undefined) {
    this.#start = start;
    this.#timing = timing;
    this.#lastSpeechAt = lastSpeechAt;
  }

  /** Whether the speech had already been quiet long enough at the start. */
  get settled(): boolean {
    return (
      this.#lastSpeechAt === undefined || this.#lastSpeechAt + this.#timing.settleMs <= this.#start
    );
  }

  onSpeech(at: number): void {
    this.#lastSpeechAt = at;
  }

  /** When the input may be sent unless more speech comes. */
  deadline(): number {
    if (this.#lastSpeechAt === undefined) return this.#start;
    return Math.min(
      this.#lastSpeechAt + this.#timing.settleMs,
      this.#start + this.#timing.timeoutMs,
    );
  }
}
