import { firstSeqOfRun } from '@screenreader-speech-capture/shared/rules';
import type { BridgeStatus } from './bridge-status.js';

/** A place in the speech: a `seq`, and the bridge run (`startedAt`) it was read from, if known. */
export interface SpeechPosition {
  seq: number;
  run?: string;
}

/** The `seq` right before the first of the run that started at `startedAt`. */
const beforeRun = (startedAt: string) => firstSeqOfRun(Date.parse(startedAt)) - 1;

/**
 * Where the speech ends now: the newest entry's `seq`, or, with an empty buffer, the one before
 * the run's first, so that a read from there notices a restart.
 */
export function endOfSpeech({ bridge, buffer }: BridgeStatus): SpeechPosition {
  const seq = buffer.lastSeq ?? Math.max(0, beforeRun(bridge.startedAt));
  return { seq, run: bridge.startedAt };
}

/** Whether the run that started at `startedAt` is another one than `position` is in. */
export function isOtherRun({ seq, run }: SpeechPosition, startedAt: string): boolean {
  if (run !== undefined) return startedAt !== run;
  // The run is unknown: it is another one if `seq` lies before this run's first. 0 means "from the
  // start" and never counts as another run.
  return seq > 0 && seq < beforeRun(startedAt);
}

/**
 * Whether a read after `since` was answered from another run: the bridge gives out entries that
 * aren't after `since` only when it never handed `since` out.
 */
export const answersFromAnotherRun = (since: number, entries: readonly { seq: number }[]) =>
  entries.some((entry) => entry.seq <= since);
