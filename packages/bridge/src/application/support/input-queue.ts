import type { InputQueue } from '../ports/internal/input-queue.js';
import type { Logger } from '../ports/out/logger.js';
import { abortReason, linkSignals } from './abort.js';

interface SerialInputQueueDeps {
  /** Aborts when the bridge shuts down, with the error pending and later requests get. */
  shutdown: AbortSignal;
  /** `[native-input]` log. */
  logger: Pick<Logger, 'warn'>;
}

/** One task at a time, in the order they came. A failed task doesn't stop the later ones. */
export class SerialInputQueue implements InputQueue {
  #tail: Promise<unknown> = Promise.resolve();

  readonly #deps: SerialInputQueueDeps;

  constructor(deps: SerialInputQueueDeps) {
    this.#deps = deps;
  }

  async exclusive<T>(
    task: (signal: AbortSignal) => Promise<T>,
    signal?: AbortSignal,
    unsent: () => string | undefined = () => undefined,
  ): Promise<T> {
    const stop = linkSignals(this.#deps.shutdown, signal);
    const run = this.#tail.then(() => {
      stop.signal.throwIfAborted();
      return task(stop.signal);
    });
    this.#tail = run.catch(() => undefined);
    try {
      return await run;
    } catch (error) {
      const what = stop.signal.aborted ? unsent() : undefined;
      if (what !== undefined) {
        this.#deps.logger.warn(`${what} (${abortReason(stop.signal).message})`);
      }
      throw error;
    } finally {
      stop.dispose();
    }
  }
}
