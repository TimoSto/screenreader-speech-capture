import { yieldEvery } from '../adapters/out/clock/yield-every.js';
import type { Pace } from '../application/ports/out/pace.js';

/** Entries a watch, wait or capture reads from the buffer before it lets other work run. */
const REPLAY_BATCH = 256;

/**
 * The `pace` of the watches, waits and captures: a fresh counter for each look through the buffer
 * (docs/usage/http-api.md, `/speech/wait`).
 */
export const replayPace = (): Pace => yieldEvery(REPLAY_BATCH);
