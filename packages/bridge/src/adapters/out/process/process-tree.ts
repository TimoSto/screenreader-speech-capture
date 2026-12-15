import { execFile, spawnSync, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import readline from 'node:readline';
import type { Logger } from '../../../application/ports/out/logger.js';
import type { KillOutcome } from '../../../application/ports/out/process-runner.js';

/** How long the process group gets after `SIGTERM` before `SIGKILL` (not on Windows). */
const TERM_GRACE_MS = 3000;

/**
 * Spawn options for a child whose whole tree `killTree` can end. On POSIX the child leads its own
 * process group. On Windows that isn't needed (`taskkill /T` walks the tree), and `detached`
 * there would open a new console window.
 */
export const treeSpawnOptions = {
  detached: process.platform !== 'win32',
  windowsHide: true,
} as const;

/** The bridge's environment for a child, without the `hiddenEnv` variables. */
export function childEnv(hiddenEnv: readonly string[] = []): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const name of hiddenEnv) delete env[name];
  return env;
}

function hasExited(child: ChildProcess): boolean {
  return child.exitCode !== null || child.signalCode !== null;
}

function killGroup(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pid, signal);
  } catch {
    // The group is already gone.
  }
}

/** Resolves after `ms`, or when `promise` settles, whichever comes first. */
export async function within(promise: Promise<unknown>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([
    promise.catch(() => undefined),
    new Promise<void>((resolve) => (timer = setTimeout(resolve, ms))),
  ]);
  clearTimeout(timer);
}

/** Runs a program to its end, with a deadline. Never rejects: a failure gives `ok: false`. */
export type Exec = (
  file: string,
  args: readonly string[],
  timeoutMs: number,
) => Promise<{ ok: boolean; stdout: string }>;

const exec: Exec = (file, args, timeoutMs) =>
  new Promise((resolve) => {
    execFile(
      file,
      [...args],
      { windowsHide: true, timeout: timeoutMs, killSignal: 'SIGKILL' },
      (error, stdout) => resolve({ ok: error === null, stdout: String(stdout) }),
    );
  });

/** Test seams of {@link killTree}. */
interface KillTreeOptions {
  platform?: NodeJS.Platform;
  exec?: Exec;
  /** How long `taskkill` and the process table query may take each. Default 5 s. */
  toolTimeoutMs?: number;
  /** How long to wait for the child's exit after it was killed. Default 5 s. */
  exitTimeoutMs?: number;
  /** Forgets the child here once it is dealt with. */
  trees?: ProcessTrees;
}

const TOOL_TIMEOUT_MS = 5000;

/**
 * The trees of the children one bridge started that may still have processes, for
 * {@link ProcessTrees.killAllNow}. One per bridge: the composition root creates it and hands it to
 * every adapter that spawns (`childProcessRunner`, `runCommand`).
 */
export class ProcessTrees {
  readonly #trees = new Set<ChildProcess>();

  /**
   * Remembers a child spawned with `treeSpawnOptions`, so `killAllNow` can end it when the bridge
   * has to exit without stopping gracefully. `killTree` forgets it (its `trees` option); so does
   * `release`.
   */
  track(child: ChildProcess): void {
    this.#trees.add(child);
  }

  /** Forgets a child that ended on its own and left nothing behind to kill. */
  release(child: ChildProcess): void {
    this.#trees.delete(child);
  }

  /**
   * Ends every tracked tree at once and synchronously, without waiting for anything. For a forced
   * exit (watchdog, second Ctrl+C), when the graceful `killTree` has no time left: exiting without
   * this leaves the browsers of the Playwright server behind.
   */
  killAllNow(platform: NodeJS.Platform = process.platform): void {
    for (const child of this.#trees) {
      const { pid } = child;
      if (pid === undefined) continue;
      if (platform === 'win32') {
        spawnSync('taskkill', ['/T', '/F', '/PID', String(pid)], {
          windowsHide: true,
          stdio: 'ignore',
          timeout: TOOL_TIMEOUT_MS,
        });
      } else {
        killGroup(pid, 'SIGKILL');
      }
    }
    this.#trees.clear();
  }
}

/**
 * Kills `child` and every process it started (docs/usage/operations.md#shutdown). On Windows,
 * `taskkill /T /F` limited to a few seconds (killing a process there doesn't kill its children;
 * the orphans of a child that already died are not hunted down, see
 * docs/implementation/decisions.md#child-process-trees-are-killed-by-the-bridge-not-the-os).
 * Elsewhere `SIGTERM` to the process group, then `SIGKILL` to whatever is left. Resolves
 * once `child` has exited (`ended`), or after a deadline if it can't be killed (`gave-up`: it stays
 * tracked in `trees`, so a forced exit tries again). Never rejects.
 * `child` must have been spawned with `treeSpawnOptions`.
 */
export async function killTree(
  child: ChildProcess,
  options: KillTreeOptions = {},
): Promise<KillOutcome> {
  const { platform = process.platform, toolTimeoutMs = TOOL_TIMEOUT_MS } = options;
  const { exitTimeoutMs = TOOL_TIMEOUT_MS, exec: run = exec, trees } = options;
  const { pid } = child;
  let outcome: KillOutcome = 'ended';
  try {
    if (pid === undefined) return outcome;
    const exited = hasExited(child) ? Promise.resolve() : once(child, 'exit');

    if (platform === 'win32') {
      if (!hasExited(child)) {
        await run('taskkill', ['/T', '/F', '/PID', String(pid)], toolTimeoutMs);
      }
      await within(exited, exitTimeoutMs);
    } else {
      killGroup(pid, 'SIGTERM');
      await within(exited, TERM_GRACE_MS);
      // Children that outlived their parent, or the parent itself after the grace period.
      killGroup(pid, 'SIGKILL');
      await within(exited, exitTimeoutMs);
    }
    outcome = hasExited(child) ? 'ended' : 'gave-up';
    return outcome;
  } finally {
    if (outcome === 'ended') trees?.release(child);
  }
}

/** Writes each line of the child's stdout as `info` and of its stderr as `warn`. */
export function pipeLines(child: ChildProcess, output: Logger): void {
  if (child.stdout) {
    readline
      .createInterface({ input: child.stdout, crlfDelay: Infinity })
      .on('line', (line) => output.info(line));
  }
  if (child.stderr) {
    readline
      .createInterface({ input: child.stderr, crlfDelay: Infinity })
      .on('line', (line) => output.warn(line));
  }
}
