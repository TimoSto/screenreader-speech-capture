import { createTerminal, flushConsole, type Terminal } from '../adapters/out/log/async-console.js';
import { guardConsole } from '../adapters/out/log/console-guard.js';
import { ProcessTrees } from '../adapters/out/process/process-tree.js';

/**
 * What a bridge shares with the process it runs in: the console its log writes to and the child
 * processes it started. Each bridge gets its own; the entry point (`main.ts`) keeps the one the
 * CLI's forced exit and final flush use, since both happen before or after there is a `Bridge`.
 */
export interface ProcessResources {
  readonly trees: ProcessTrees;
  readonly terminal: Terminal;
  /**
   * For an exit that can't wait for `stop()`: ends the child service's process tree at once,
   * synchronously (docs/usage/operations.md#shutdown).
   */
  killNow(): void;
  /** Writes out the console output that is still buffered, before the process exits. */
  flush(): Promise<void>;
}

export function createProcessResources(): ProcessResources {
  // First of all: from here on a closed stdout or stderr doesn't end the process.
  guardConsole();
  const trees = new ProcessTrees();
  const terminal = createTerminal();
  return {
    trees,
    terminal,
    killNow: () => trees.killAllNow(),
    async flush() {
      await terminal.flush();
      await flushConsole();
    },
  };
}
