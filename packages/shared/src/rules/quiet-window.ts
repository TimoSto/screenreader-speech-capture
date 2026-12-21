/**
 * When a recording of speech ends (docs/usage/native-input.md#capturing-the-speech-an-input-causes).
 * The bridge applies it to the captures of its input, the client in `waitForSilence` and `record`,
 * so both must use this one copy: it belongs to the contract, not to either side. They differ in
 * their clock, and in what they do with speech found after the deadline
 * (docs/implementation/decisions.md#captures-of-native-input-run-on-the-bridge).
 *
 * All times are numbers in one unit on one clock; which clock is the caller's choice.
 */

export interface QuietTiming {
  /** Speech counts as paused after this long without new speech. */
  readonly quietFor: number;
  /** How long the first speech may take; `undefined`: silence is counted from the start. */
  readonly firstWithin: number | undefined;
  /** The longest the recording lasts. */
  readonly timeout: number;
}

/** The speech paused (`silent`), none came (`no-speech`), or it didn't pause in time (`timeout`). */
export type QuietEnd = 'silent' | 'no-speech' | 'timeout';

/**
 * When the speech so far counts as paused, `undefined` while the first is still awaited. Not before
 * `quietFor` after the start: speech from before it says nothing about what comes after.
 */
function quietAt(
  start: number,
  { quietFor, firstWithin }: QuietTiming,
  lastSpeech: number | undefined,
): number | undefined {
  if (lastSpeech === undefined && firstWithin !== undefined) return undefined;
  return Math.max(lastSpeech ?? start, start) + quietFor;
}

/** When a recording that began at `start` ends unless more speech comes. */
export function quietDeadline(
  start: number,
  timing: QuietTiming,
  lastSpeech: number | undefined,
): number {
  // Without an end of quiet there is a `firstWithin`.
  const due = quietAt(start, timing, lastSpeech) ?? start + timing.firstWithin!;
  return Math.min(due, start + timing.timeout);
}

/**
 * How the recording ends if no more speech comes. Judged from when speech came, not from the time
 * now: timers may fire a little early. Never `no-speech` without a `firstWithin`.
 */
export function quietEnd(
  start: number,
  timing: QuietTiming,
  lastSpeech: number | undefined,
): QuietEnd {
  const at = quietAt(start, timing, lastSpeech);
  if (at === undefined) return 'no-speech';
  return at <= start + timing.timeout ? 'silent' : 'timeout';
}
