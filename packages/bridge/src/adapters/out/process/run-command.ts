import { spawn } from 'node:child_process';
import type { Logger } from '../../../application/ports/out/logger.js';
import type { RunCommand } from '../../common/process/run-command.js';
import {
  childEnv,
  killTree,
  pipeLines,
  type ProcessTrees,
  treeSpawnOptions,
  within,
} from './process-tree.js';

/** Longest an install step may take (a slow connection downloading Chromium included). */
export const RUN_TIMEOUT_MS = 10 * 60_000;

/** How long the output of an ended tree may take to close before it is given up. */
const OUTPUT_GRACE_MS = 1000;

/**
 * `RunCommand` that writes the program's output to `output` (stdout `info`, stderr `warn`). The
 * program runs in its own process tree, which ends when `signal` aborts or `timeoutMs` passes:
 * on Windows the default kill would only end `cmd.exe` and leave npm running. It doesn't inherit
 * the `hiddenEnv` variables of the bridge's environment. `trees` tracks the program for a forced
 * exit.
 */
export function runCommand(
  output: Logger,
  trees: ProcessTrees,
  hiddenEnv?: readonly string[],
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

    const closed = new Promise<[number | null, string | null]>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (c: number | null, s: string | null) => resolve([c, s]));
    });

    let ended: 'aborted' | 'timeout' | undefined;
    let killed: Promise<void> | undefined;
    let giveUp!: () => void;
    const gaveUp = new Promise<[null, null]>((resolve) => (giveUp = () => resolve([null, null])));
    // `close` needs every process that holds the output to be gone. One that left the tree, or that
    // couldn't be killed, would keep a stopped command pending for as long as it runs.
    const killAndLetGo = async () => {
      await killTree(child, { trees });
      await within(closed, OUTPUT_GRACE_MS);
      child.stdout?.destroy();
      child.stderr?.destroy();
      giveUp();
    };
    const end = (why: 'aborted' | 'timeout') => {
      ended ??= why;
      killed ??= killAndLetGo();
    };
    const onAbort = () => end('aborted');
    signal?.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => end('timeout'), timeoutMs);
    const line = `${command} ${args.join(' ')}`;
    try {
      const [code, exitSignal] = await Promise.race([closed, gaveUp]);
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
