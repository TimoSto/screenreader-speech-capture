import type { ProcessTree } from '../../../application/ports/out/process-tree.js';
import { AppError } from '../../../domain/errors.js';

/** The process tree where it can't be read (not Windows, or `koffi` could not be loaded). */
export class DisabledProcessTree implements ProcessTree {
  readonly #reason: string;

  constructor(reason: string) {
    this.#reason = reason;
  }

  treeOf(_rootPid: number): Promise<Set<number>> {
    return Promise.reject(
      new AppError('input-disabled', `Processes can't be read: ${this.#reason}`),
    );
  }
}
