import { setImmediate } from 'node:timers/promises';
import type { Pace } from '../../../application/ports/out/pace.js';

/**
 * A {@link Pace} for a replay or a wait's look through the buffer: lets other work
 * run (speech capture, other requests) every `n` entries.
 */
export function yieldEvery(n: number): Pace {
  let count = 0;
  return () => (++count % n === 0 ? setImmediate() : undefined);
}
