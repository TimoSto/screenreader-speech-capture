import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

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
  /** Gets the output so far; returns `undefined` until the server is ready. */
  ready: (output: string) => T | undefined;
}

export interface ServerProcess<T> {
  /** What `ready` returned. */
  readonly ready: T;
  /**
   * Stops the process: `SIGTERM`, then `SIGKILL` if it doesn't end in time. Returns how it ended
   * and everything it printed; a further call returns the same.
   */
  stop(): Promise<ProcessResult>;
}

/** Starts a server process and resolves once it is ready. A failed start leaves no process. */
export async function startProcess<T>({
  name,
  script,
  nodeArgs = [],
  args = [],
  env,
  ready,
}: ServerOptions<T>): Promise<ServerProcess<T>> {
  if (!existsSync(script)) throw new Error(`${script} is missing: run \`pnpm build\` first`);
  const child = spawn(process.execPath, [...nodeArgs, script, ...args], {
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
    child.kill('SIGTERM');
    const kill = setTimeout(() => child.kill('SIGKILL'), STOP_TIMEOUT_MS);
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
    return { ready: found, stop };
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
