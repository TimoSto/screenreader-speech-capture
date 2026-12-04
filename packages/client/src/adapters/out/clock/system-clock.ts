import { setTimeout } from 'node:timers/promises';
import type { Clock } from '../../../application/ports/out/clock.js';

/** The longest delay a Node timer takes: it runs a longer one after 1 ms. */
const MAX_TIMER_MS = 2 ** 31 - 1;

export class SystemClock implements Clock {
  now(): number {
    return performance.now();
  }

  async sleep(ms: number, signal?: AbortSignal): Promise<void> {
    // In as many timers as it takes; `Infinity` only ends with the signal.
    let left = ms;
    do {
      const step = Math.min(left, MAX_TIMER_MS);
      try {
        await setTimeout(step, undefined, signal ? { signal } : undefined);
      } catch (error) {
        // Node rejects with an `AbortError` of its own, the signal's reason only as its `cause`.
        signal?.throwIfAborted();
        throw error;
      }
      left -= step;
    } while (left > 0);
  }
}
