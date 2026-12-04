import { setImmediate } from 'node:timers/promises';

/**
 * A `pace` for a replay or a wait's look through the buffer (`FollowOptions`): lets other work
 * run (speech capture, other requests) every `n` entries.
 */
export function yieldEvery(n: number): () => Promise<void> | undefined {
  let count = 0;
  return () => (++count % n === 0 ? setImmediate() : undefined);
}

/** Entries a wait or capture looks through before it lets other work run. */
const REPLAY_BATCH = 256;

/**
 * The `pace` of the waits and captures: a fresh counter for each look through the buffer
 * (docs/usage/http-api.md, `/speech/wait`).
 */
export const replayPace = (): (() => Promise<void> | undefined) => yieldEvery(REPLAY_BATCH);
