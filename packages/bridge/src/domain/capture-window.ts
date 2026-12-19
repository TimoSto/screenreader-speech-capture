import type { SpeechEntry } from './speech-entry.js';

// The timing rules of an input capture (docs/usage/native-input.md#capturing-the-speech-an-input-causes).
// Times are in ms on the monotonic clock (`SpeechEntry.receivedTick`), so setting the system time
// doesn't move a deadline.

/**
 * How a capture ended: the speech paused (`silent`), none came (`no-speech`), or it didn't pause
 * in time (`timeout`).
 */
export type CaptureEnd = 'silent' | 'no-speech' | 'timeout';

export interface CaptureTiming {
  /** Speech counts as paused after this long without new speech, once the input was sent. */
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

  /**
   * Adds speech, in the order it was received. `false`: it was received after the deadline, so the
   * capture was over by then and leaves it out. A capture can be handed speech that late when it
   * reads it from the log.
   */
  onSpeech(entry: SpeechEntry): boolean {
    const at = entry.receivedTick;
    if (at > this.deadline()) return false;
    this.#lastSpeechAt = at;
    if (this.#entries.length < this.#maxEntries) this.#entries.push(entry);
    else this.#omitted++;
    return true;
  }

  /** When the capture ends unless more speech comes. */
  deadline(): number {
    return Math.min(this.#quietAt() ?? this.#sentAt + this.#timing.firstWithinMs, this.#end);
  }

  /**
   * What the capture holds once its deadline has passed. The status comes from the entries' times,
   * not from the time now: timers may fire a little early.
   */
  result(): { status: CaptureEnd; entries: SpeechEntry[]; omitted: number } {
    const quietAt = this.#quietAt();
    const status =
      quietAt === undefined ? 'no-speech' : quietAt <= this.#end ? 'silent' : 'timeout';
    return { status, entries: this.#entries, omitted: this.#omitted };
  }

  /**
   * When the speech so far counts as paused, `undefined` before any. Not before `quietForMs` after
   * the input was sent: the pause between two keys of a sequence says nothing about the last one.
   */
  #quietAt(): number | undefined {
    if (this.#lastSpeechAt === undefined) return undefined;
    return Math.max(this.#lastSpeechAt, this.#sentAt) + this.#timing.quietForMs;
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
