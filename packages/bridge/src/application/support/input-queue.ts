import type { Logger } from '../ports/out/logger.js';
import { abortReason, linkSignals } from './abort.js';

interface InputQueueDeps {
  /** Aborts when the bridge shuts down, with the error pending and later requests get. */
  shutdown: AbortSignal;
  /** `[native-input]` log. */
  logger: Pick<Logger, 'warn'>;
}

/**
 * The queue every native input request runs in, so other work can't interleave with input. One task
 * at a time, in the order they came. A failed task doesn't stop the later ones.
 */
export class InputQueue {
  #tail: Promise<unknown> = Promise.resolve();

  readonly #deps: InputQueueDeps;

  constructor(deps: InputQueueDeps) {
    this.#deps = deps;
  }

  /** Resolves once the tasks queued so far have ended, failed ones too. */
  async drain(): Promise<void> {
    await this.#tail;
  }

  /**
   * Runs `task` after the input already queued; nothing queued later starts before it ends. If
   * `signal` aborts or the bridge shuts down first, `task` never runs and the call rejects with
   * that reason. A running task learns about it from the signal it is given. For the log, `unsent`
   * describes what a request stopped this way did not send (`undefined`: nothing).
   */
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
