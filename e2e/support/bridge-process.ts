import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ConfigPatchDto } from '@screenreader-speech-capture/shared';
import { runProcess, startProcess, type ProcessResult } from './process.js';

/** The bundled CLI, as published. */
const CLI = fileURLToPath(new URL('../../packages/bridge/dist/cli.mjs', import.meta.url));

/** What a bridge is preloaded with. There is no way to get the real native input. */
const NATIVE_INPUT = {
  fake: new URL('./fake-native-input.mjs', import.meta.url).href,
  off: new URL('./no-native-input.mjs', import.meta.url).href,
};

export interface BridgeOptions {
  /** More CLI flags, after the harness's own. */
  args?: readonly string[];
  /** Environment variables, on top of the shell's without its `SR_SPEECH_*`. */
  env?: Readonly<Record<string, string>>;
  /**
   * `flag` (the default): a free speech port by `--tcp-port`, which the config file can't change.
   * `config`: the one `config` sets (`tcp.port`), so the Settings page can change it.
   */
  tcpPort?: 'flag' | 'config';
  /** What the config file holds at the start, also settings no bridge knows. Default: no file. */
  config?: ConfigPatchDto | Record<string, unknown>;
  /**
   * `fake` (the default): input is recorded, see {@link BridgeProcess.inputCalls}. `off`: the
   * bridge reports native input as unavailable.
   */
  nativeInput?: keyof typeof NATIVE_INPUT;
  /**
   * On Windows, `terminate` and `stop` end the bridge with Ctrl+Break, as at a console, so it shuts
   * down gracefully (`SIGBREAK`). Without it the process is killed. No effect elsewhere.
   */
  graceful?: boolean;
}

/** A call of the fake robotjs: its name, then its arguments. */
export type InputCall = readonly [string, ...unknown[]];

export interface BridgeProcess {
  /** Origin of the HTTP API. */
  readonly url: string;
  /** Where the socket voice connects. */
  readonly tcpPort: number;
  /** The file the bridge reads and saves its settings in. */
  readonly configFile: string;
  /** The file of the bridge's own log (`--bridge-log`). */
  readonly logFile: string;
  /** What the fake native input was asked to do since this process started, oldest first. */
  inputCalls(): Promise<InputCall[]>;
  /**
   * Stops the process and starts a new one with the same files, flags and variables. Its ports are
   * new ones, except with `keepHttpPort`, for a client that keeps the URL. Use the returned bridge
   * from then on, and stop it.
   */
  restart(options?: { keepHttpPort?: boolean }): Promise<BridgeProcess>;
  /**
   * Ends the process with `SIGTERM` (Ctrl+Break with `graceful` on Windows) and returns its exit code and output. Its files stay until
   * `stop`.
   */
  terminate(): Promise<ProcessResult>;
  /** Closes the reading end of its stdout and stderr: the bridge's next write there fails. */
  closeOutput(): void;
  /** Stops the process and removes its temporary files. */
  stop(): Promise<void>;
}

/**
 * The bound ports and the output, once the whole ready summary is there (`native input` is its
 * last row).
 */
function readyPorts(
  output: string,
): { tcp: number; http: number; httpHost: string; output: string } | undefined {
  if (!/ INFO .* native input +\S+/.test(output)) return undefined;
  const tcp = / speech capture +127\.0\.0\.1:(\d+)/.exec(output)?.[1];
  // 127.0.0.1, or the address `--http-host` names.
  const http = / HTTP API.* http:\/\/(\[[^\]]+\]|[^\s:/]+):(\d+)/.exec(output);
  if (tcp === undefined || http === null) return undefined;
  return { tcp: Number(tcp), http: Number(http[2]), httpHost: http[1]!, output };
}

/** The environment without the developer's bridge settings (`SR_SPEECH_*`), plus `env`. */
function bridgeEnv(env: BridgeOptions['env']): NodeJS.ProcessEnv {
  const entries = Object.entries(process.env).filter(([name]) => !name.startsWith('SR_SPEECH_'));
  return { ...Object.fromEntries(entries), NO_COLOR: '1', ...env };
}

/** A temporary folder for one bridge's files, with the config file written. */
async function createFiles(config: BridgeOptions['config']) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sr-speech-e2e-'));
  const configFile = path.join(dir, 'config.json');
  if (config) await fs.writeFile(configFile, JSON.stringify(config));
  return {
    configFile,
    logFile: path.join(dir, 'bridge.log'),
    inputLog: path.join(dir, 'input.log'),
    remove: () => fs.rm(dir, { recursive: true, force: true }),
  };
}

type Files = Awaited<ReturnType<typeof createFiles>>;

/** What every bridge runs with: free loopback ports, no services, no real input, its own files. */
function command(
  files: Files,
  { args = [], env, nativeInput = 'fake', tcpPort = 'flag' }: BridgeOptions,
) {
  return {
    script: CLI,
    nodeArgs: ['--import', NATIVE_INPUT[nativeInput]],
    args: [
      ...['--tcp-host', '127.0.0.1', ...(tcpPort === 'flag' ? ['--tcp-port', '0'] : [])],
      ...['--http-host', '127.0.0.1', '--http-port', '0'],
      ...['--no-playwright'],
      ...['--config', files.configFile],
      ...['--bridge-log', files.logFile],
      ...args,
    ],
    env: { ...bridgeEnv(env), SR_E2E_INPUT_LOG: files.inputLog },
  };
}

/** The lines of the fake's log, none while nothing has loaded it. */
async function readInputLog(file: string): Promise<InputCall[]> {
  const text = await fs.readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  return text
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as InputCall);
}

/**
 * Throws unless the preload took effect, so no test gets a bridge that types on this machine. The
 * bridge loads its input before the ready summary, so both signs are there by then.
 */
async function assertNoRealInput(
  files: Files,
  { nativeInput = 'fake' }: BridgeOptions,
  summary: string,
): Promise<void> {
  const replaced =
    nativeInput === 'fake'
      ? (await readInputLog(files.inputLog)).some(([name]) => name === 'loaded')
      : /native input +off\b/.test(summary);
  if (!replaced) {
    throw new Error(`The bridge may have real native input (${nativeInput}):\n${summary}`);
  }
}

async function launch(files: Files, options: BridgeOptions): Promise<BridgeProcess> {
  // A restart must not pass the check below with the line of the process before.
  await fs.rm(files.inputLog, { force: true });
  const server = await startProcess({
    name: 'The bridge',
    ...command(files, options),
    graceful: options.graceful ?? false,
    ready: readyPorts,
  });
  try {
    await assertNoRealInput(files, options, server.ready.output);
  } catch (error) {
    await server.stop();
    throw error;
  }
  return {
    url: `http://${server.ready.httpHost}:${server.ready.http}`,
    tcpPort: server.ready.tcp,
    configFile: files.configFile,
    logFile: files.logFile,
    inputCalls: async () =>
      (await readInputLog(files.inputLog)).filter(([name]) => name !== 'loaded'),
    restart: async ({ keepHttpPort = false } = {}) => {
      await server.stop();
      // The last of two same flags wins over the harness's free port.
      const port = keepHttpPort ? ['--http-port', String(server.ready.http)] : [];
      return launch(files, { ...options, args: [...(options.args ?? []), ...port] });
    },
    terminate: () => server.stop(),
    closeOutput: () => server.closeOutput(),
    stop: async () => {
      await server.stop();
      await files.remove();
    },
  };
}

/**
 * Starts the built bridge on free loopback ports, without Playwright, with a config file
 * and a log of its own. Native input is a recording fake, or off: nothing reaches this machine.
 */
export async function startBridge(options: BridgeOptions = {}): Promise<BridgeProcess> {
  const files = await createFiles(options.config);
  try {
    return await launch(files, options);
  } catch (error) {
    await files.remove();
    throw error;
  }
}

/** Runs the built bridge like {@link startBridge}, for a start that is expected to fail. */
export async function runBridge(
  options: BridgeOptions = {},
): Promise<ProcessResult & { configFile: string }> {
  const files = await createFiles(options.config);
  try {
    return { ...(await runProcess(command(files, options))), configFile: files.configFile };
  } finally {
    await files.remove();
  }
}
