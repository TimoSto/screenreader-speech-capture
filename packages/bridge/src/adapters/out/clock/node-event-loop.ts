import { setImmediate } from 'node:timers/promises';
import type { EventLoop } from '../../../application/ports/out/event-loop.js';

/** `setImmediate` runs after the I/O that is due, a microtask or `nextTick` would run before it. */
export class NodeEventLoop implements EventLoop {
  turn(): Promise<void> {
    return setImmediate();
  }
}
