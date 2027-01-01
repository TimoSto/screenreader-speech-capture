import {
  quietDeadline,
  quietEnd,
  type QuietEnd,
  type QuietTiming,
} from '@screenreader-speech-capture/shared/rules';
import type { SpeechEntry } from './speech-entry.js';

// The timing rules of an input capture (docs/usage/native-input.md#capturing-the-speech-an-input-causes).
// Times are in ms on the monotonic clock (`SpeechEntry.receivedTick`), so setting the system time
// doesn't move a deadline.

/** How a capture ended. */
export type CaptureEnd = QuietEnd;

export interface CaptureTiming {
  /** Speech counts as paused after this long without new speech, once the input was sent. */
  readonly quietForMs: number;
  /** How long the first speech may take. */
  readonly firstWithinMs: number;
  /** The longest a capture lasts. */
  readonly timeoutMs: number;
}

/**
 * Collects the speech an input causes: all of it while the input is being sent, then until the
 * speech pauses, none comes at all, or time runs out.
 */
export class CaptureWindow {
  readonly #entries: SpeechEntry[] = [];
  #omitted = 0;
  #lastSpeechAt: number | undefined;
  /** When the whole input was sent. Until then, nothing ends the capture. */
  #sentAt = Infinity;
  readonly #timing: QuietTiming;
  readonly #maxEntries: number;

  /** @param maxEntries The first entries kept; later ones are only counted. */
  constructor(timing: CaptureTiming, maxEntries: number) {
    this.#timing = {
      quietFor: timing.quietForMs,
      firstWithin: timing.firstWithinMs,
      timeout: timing.timeoutMs,
    };
    this.#maxEntries = maxEntries;
  }

  /** The whole input was sent: the capture's times count from here. */
  sent(at: number): void {
    this.#sentAt = at;
  }

  /**
   * Adds speech, in the order it was received. `false`: it was received after the deadline, so the
   * capture was over by then and leaves it out. That happens when the timer fires late.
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
    return quietDeadline(this.#sentAt, this.#timing, this.#lastSpeechAt);
  }

  /** What the capture holds once its deadline has passed, so only after {@link sent}. */
  result(): { status: CaptureEnd; entries: SpeechEntry[]; omitted: number } {
    const status = quietEnd(this.#sentAt, this.#timing, this.#lastSpeechAt);
    return { status, entries: this.#entries, omitted: this.#omitted };
  }
}

export interface SettleTiming {
  readonly settleMs: number;
  /** When the wait ends even if the speech goes on. */
  readonly end: number;
}

/**
 * When a capture's settle step ends at the latest. It waits twice
 * (docs/usage/native-input.md#capturing-the-speech-an-input-causes): before the request joins the
 * input queue (`outside`), until `timeoutMs` after the request; and in the queue (`inQueue`), for
 * speech that came while it waited there, at most `holdMs`, so it holds other input only briefly.
 */
export const settleEnds = {
  outside: (requestedAt: number, timeoutMs: number): number => requestedAt + timeoutMs,
  inQueue: (outsideEnd: number, now: number, holdMs: number): number =>
    Math.min(outsideEnd, now + holdMs),
};

/**
 * The wait before an input until the newest speech is `settleMs` old, at most until `end`: after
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
    return Math.max(
      this.#start,
      Math.min(this.#lastSpeechAt + this.#timing.settleMs, this.#timing.end),
    );
  }
}
