import { spawn } from 'node:child_process';
import type { Logger } from '../../../application/ports/out/logger.js';
import type { RunCommand } from '../../../application/ports/out/run-command.js';
import { childEnv, killTree, pipeLines, ProcessTrees, treeSpawnOptions } from './process-tree.js';

/** Longest an install step may take (a slow connection downloading Chromium included). */
export const RUN_TIMEOUT_MS = 10 * 60_000;

/**
 * `RunCommand` that writes the program's output to `output` (stdout `info`, stderr `warn`). The
 * program runs in its own process tree, which ends when `signal` aborts or `timeoutMs` passes:
 * on Windows the default kill would only end `cmd.exe` and leave npm running. It doesn't inherit
 * the `hiddenEnv` variables of the bridge's environment. `trees` tracks the program for a forced
 * exit.
 */
export function runCommand(
  output: Logger,
  hiddenEnv?: readonly string[],
  trees: ProcessTrees = new ProcessTrees(),
): RunCommand {
  return async (command, args, { cwd, shell = false, signal, timeoutMs = RUN_TIMEOUT_MS } = {}) => {
    signal?.throwIfAborted();
    const spawnOptions = { cwd, env: childEnv(hiddenEnv), ...treeSpawnOptions };
    const child = shell
      ? spawn([command, ...args].join(' '), { ...spawnOptions, shell: true })
      : spawn(command, [...args], spawnOptions);
    trees.track(child);
    child.stdin?.end();
    pipeLines(child, output);

    let ended: 'aborted' | 'timeout' | undefined;
    let killed: Promise<void> | undefined;
    const end = (why: 'aborted' | 'timeout') => {
      ended ??= why;
      killed ??= killTree(child, { trees });
    };
    const onAbort = () => end('aborted');
    signal?.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => end('timeout'), timeoutMs);
    const line = `${command} ${args.join(' ')}`;
    try {
      const [code, exitSignal] = await new Promise<[number | null, string | null]>(
        (resolve, reject) => {
          child.once('error', reject);
          child.once('close', (c: number | null, s: string | null) => resolve([c, s]));
        },
      );
      if (ended === 'timeout') {
        throw new Error(`${line} did not finish within ${Math.round(timeoutMs / 1000)} s`);
      }
      if (ended === 'aborted') throw new Error(`${line} was stopped`);
      if (code !== 0) {
        const how = code === null ? `was killed (${exitSignal})` : `exited with code ${code}`;
        throw new Error(`${line} ${how}`);
      }
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      // The program may be gone while processes it started are not: settle only once the whole
      // tree is. `killTree` stops tracking it itself; otherwise the tree is gone by now.
      if (killed === undefined) trees.release(child);
      else await killed;
    }
  };
}
