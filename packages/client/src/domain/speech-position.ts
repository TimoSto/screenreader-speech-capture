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
 * The end of speech is the highest `seq` handed out in this run, even if that entry was later
 * cleared or dropped. Bridges before API 1.43 only report the newest remaining entry. With an
 * empty buffer, use the position just before the run's first `seq` so a read can detect a restart.
 */
export function endOfSpeech({ bridge, buffer }: BridgeStatus): SpeechPosition {
  const seq = buffer.headSeq ?? buffer.lastSeq ?? Math.max(0, beforeRun(bridge.startedAt));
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

/**
 * Follows the `seq`s received after a position. A bridge hands them out without holes, so a missing
 * one was cleared or dropped before it was received. That may have been a marker: nothing tells.
 */
export class SeqTrail {
  #last: number;
  #gap = false;

  constructor(since: number) {
    this.#last = since;
  }

  /** The `seq` received last, or the position it started at. */
  get last(): number {
    return this.#last;
  }

  /** Whether an entry was handed out that never came. */
  get gap(): boolean {
    return this.#gap;
  }

  add(seq: number): void {
    if (seq !== this.#last + 1) this.#gap = true;
    this.#last = seq;
  }

  /** Everything up to `headSeq` was handed out before the latest read, so it should have come. */
  expectUpTo(headSeq: number): void {
    if (headSeq > this.#last) this.#gap = true;
  }
}
