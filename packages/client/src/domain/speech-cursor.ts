/**
 * A client's read position in the speech (docs/usage/client.md#the-cursor): the `seq` of the last
 * entry it consumed. One per client, shared by the waits and the recordings.
 */
export class SpeechCursor {
  /**
   * `seq` keeps rising across bridge restarts (it starts at the bridge's start time), so a cursor
   * from before a restart reads the new run from its start. The bridge says that such a read is
   * incomplete (`truncated`, API 1.29).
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
   * Call when an operation that consumes speech starts (a wait, a recording). The returned function
   * moves the cursor to what it consumed: only forward, so operations running at the same time
   * can't move it back, and not past an explicit move made meanwhile.
   */
  track(): (seq: number) => void {
    const moves = this.#moves;
    return (seq) => {
      if (moves === this.#moves && seq > this.#seq) this.#seq = seq;
    };
  }
}
