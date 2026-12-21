/** What an operation that consumes speech does to the cursor ({@link SpeechCursor.track}). */
export interface CursorUpdate {
  /**
   * Moves the cursor to what the operation consumed: only forward, so operations running at the
   * same time can't move it back.
   */
  advance(seq: number): void;
  /**
   * For a read after `since` that was answered with entries which aren't after it: the bridge never
   * handed `since` out, so a cursor there or above is from another run, and starts over.
   */
  rewind(since: number): void;
  /**
   * For an operation that knows the newest `seq` the bridge had handed out after it started (a
   * capture's `startSeq`): a cursor that was above it is from another run.
   */
  headWas(head: number): void;
  /**
   * The position to check with a read, for an operation that consumed up to `end`: the cursor as it
   * was at the start, if the cursor is still there or above and `end` is below it. Such an `end` is
   * normal (an explicit `since`, a scoped clear), or the cursor is from another run.
   */
  doubtful(end: number): number | undefined;
}

/**
 * A client's read position in the speech (docs/usage/client.md#the-cursor): the `seq` of the last
 * entry it consumed. One per client, shared by the waits and the recordings.
 */
export class SpeechCursor {
  /**
   * `seq` keeps rising across bridge restarts (it starts at the bridge's start time), so a cursor
   * from before a restart reads the new run from its start. The bridge says that such a read is
   * incomplete (`truncated`).
   */
  #seq = 0;
  /** Counts the explicit moves. */
  #moves = 0;

  get seq(): number {
    return this.#seq;
  }

  /** An explicit move (`setCursor`, `clear`, `startSession`): sets the cursor, also backwards. */
  moveTo(seq: number): void {
    this.#seq = seq;
    this.#moves++;
  }

  /**
   * Call when an operation that consumes speech starts (a wait, a recording). What it returns
   * leaves the cursor alone after an explicit move made meanwhile.
   */
  track(): CursorUpdate {
    const moves = this.#moves;
    const startedAt = this.#seq;
    const advance = (seq: number) => {
      if (moves === this.#moves && seq > this.#seq) this.#seq = seq;
    };
    const rewind = (since: number) => {
      if (moves === this.#moves && this.#seq >= since) this.#seq = 0;
    };
    return {
      advance,
      rewind,
      headWas: (head) => {
        if (head < startedAt) rewind(startedAt);
      },
      doubtful: (end) =>
        moves === this.#moves && end < startedAt && this.#seq >= startedAt ? startedAt : undefined,
    };
  }
}
