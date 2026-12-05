import type { Logger } from '../ports/out/logger.js';
import { abortReason, linkSignals } from './abort.js';

/** The queue every native input request runs in, so other work can't interleave with input. */
export interface InputQueue {
  /**
   * Runs `task` after the input already queued; nothing queued later starts before it ends. If
   * `signal` aborts or the bridge shuts down first, `task` never runs and the call rejects with
   * that reason. A running task learns about it from the signal it is given. For the log, `unsent`
   * describes what a request stopped this way did not send (`undefined`: nothing).
   */
  exclusive<T>(
    task: (signal: AbortSignal) => Promise<T>,
    signal?: AbortSignal,
    unsent?: () => string | undefined,
  ): Promise<T>;
}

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
