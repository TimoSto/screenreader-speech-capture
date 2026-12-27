import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const READY_TIMEOUT_MS = 15_000;
const STOP_TIMEOUT_MS = 5_000;

interface ServerOptions<T> {
  /** The name used in error messages. */
  name: string;
  /** A script of the built artifacts, run with this Node. */
  script: string;
  /** Flags of Node itself, before the script. */
  nodeArgs?: readonly string[];
  args?: readonly string[];
  env: NodeJS.ProcessEnv;
  /**
   * Windows only: ends the process with Ctrl+Break, as at a console, instead of killing it (there
   * is no `SIGTERM` there). Ignored elsewhere.
   */
  graceful?: boolean;
  /** Gets the output so far; returns `undefined` until the server is ready. */
  ready: (output: string) => T | undefined;
}

export interface ServerProcess<T> {
  /** What `ready` returned. */
  readonly ready: T;
  /**
   * Stops the process: `SIGTERM` (Ctrl+Break with `graceful` on Windows), then a kill if it
   * doesn't end in time. Returns how it ended
   * and everything it printed; a further call returns the same.
   */
  stop(): Promise<ProcessResult>;
  /** Closes our end of the process's stdout and stderr, like a parent that stops reading. */
  closeOutput(): void;
}

const CTRL_BREAK_HOST = fileURLToPath(new URL('./ctrl-break-host.mjs', import.meta.url));

/** Ends the process, and on Windows its children (the host's bridge) too. */
function forceKill(child: ChildProcess, tree: boolean): void {
  if (tree && child.pid !== undefined) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
  } else {
    child.kill('SIGKILL');
  }
}

/** Starts a server process and resolves once it is ready. A failed start leaves no process. */
export async function startProcess<T>({
  name,
  script,
  nodeArgs = [],
  args = [],
  env,
  graceful = false,
  ready,
}: ServerOptions<T>): Promise<ServerProcess<T>> {
  if (!existsSync(script)) throw new Error(`${script} is missing: run \`pnpm build\` first`);
  const viaHost = graceful && process.platform === 'win32';
  const child = viaHost
    ? spawn(process.execPath, [CTRL_BREAK_HOST, ...nodeArgs, script, ...args], {
        env,
        // No console of its own: the bridge gets a new one, which the host can reach.
        detached: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      })
    : spawn(process.execPath, [...nodeArgs, script, ...args], {
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
  let stdout = '';
  let stderr = '';
  // `close`, not `exit`: the output has been read to its end by then.
  const closed = new Promise<ProcessResult>((resolve) =>
    child.once('close', (code) => resolve({ code, stdout, stderr })),
  );

  const stop = async () => {
    if (viaHost) child.stdin?.end('break\n');
    else child.kill('SIGTERM');
    const kill = setTimeout(() => forceKill(child, viaHost), STOP_TIMEOUT_MS);
    const result = await closed;
    clearTimeout(kill);
    return result;
  };

  let output = '';
  let timeout: NodeJS.Timeout | undefined;
  try {
    const found = await new Promise<T>((resolve, reject) => {
      const fail = (reason: string) => reject(new Error(`${name} ${reason}:\n${output}`));
      timeout = setTimeout(() => fail('was not ready in time'), READY_TIMEOUT_MS);
      const read = (chunk: string) => {
        output += chunk;
        const result = ready(output);
        if (result !== undefined) resolve(result);
      };
      child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
        stdout += chunk;
        read(chunk);
      });
      child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
        stderr += chunk;
        read(chunk);
      });
      child.once('error', reject);
      void closed.then(() => fail('exited before it was ready'));
    });
    const closeOutput = () => {
      child.stdout.destroy();
      child.stderr.destroy();
    };
    return { ready: found, stop, closeOutput };
  } catch (error) {
    await stop();
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export interface ProcessResult {
  /** The exit code, `null` if a signal ended the process. */
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/** Runs a script of the built artifacts until it exits, for example a start that fails. */
export async function runProcess({
  script,
  nodeArgs = [],
  args = [],
  env,
}: Pick<ServerOptions<never>, 'script' | 'nodeArgs' | 'args' | 'env'>): Promise<ProcessResult> {
  if (!existsSync(script)) throw new Error(`${script} is missing: run \`pnpm build\` first`);
  const child = spawn(process.execPath, [...nodeArgs, script, ...args], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    // A server that starts after all doesn't hang the test.
    timeout: READY_TIMEOUT_MS,
    killSignal: 'SIGKILL',
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
  return { code, stdout, stderr };
}
