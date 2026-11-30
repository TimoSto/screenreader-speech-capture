import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ConfigPatchDto } from '@screenreader-speech-capture/shared';
import { runProcess, startProcess, type ProcessResult } from './process.js';

/** The bundled CLI, as published. */
const CLI = fileURLToPath(new URL('../../packages/bridge/dist/cli.mjs', import.meta.url));

export interface BridgeOptions {
  /** More CLI flags, after the harness's own. */
  args?: readonly string[];
  /** Environment variables, on top of the shell's without its `SR_SPEECH_*`. */
  env?: Readonly<Record<string, string>>;
  /** What the config file holds at the start, also settings no bridge knows. Default: no file. */
  config?: ConfigPatchDto | Record<string, unknown>;
}

export interface BridgeProcess {
  /** Origin of the HTTP API. */
  readonly url: string;
  /** Where the socket voice connects. */
  readonly tcpPort: number;
  /** The file the bridge reads and saves its settings in. */
  readonly configFile: string;
  /** The file of the bridge's own log (`--bridge-log`). */
  readonly logFile: string;
  /**
   * Stops the process and starts a new one with the same files, flags and variables. Its ports are
   * new ones, except with `keepHttpPort`, for a client that keeps the URL. Use the returned bridge
   * from then on, and stop it.
   */
  restart(options?: { keepHttpPort?: boolean }): Promise<BridgeProcess>;
  /**
   * Ends the process with `SIGTERM` and returns its exit code and output. Its files stay until
   * `stop`.
   */
  terminate(): Promise<ProcessResult>;
  /** Stops the process and removes its temporary files. */
  stop(): Promise<void>;
}

/** The bound ports, once the whole ready summary is there (`native input` is its last row). */
function readyPorts(output: string): { tcp: number; http: number } | undefined {
  if (!/ INFO .* native input +\S+/.test(output)) return undefined;
  const tcp = / speech capture +127\.0\.0\.1:(\d+)/.exec(output)?.[1];
  const http = / HTTP API.* http:\/\/127\.0\.0\.1:(\d+)/.exec(output)?.[1];
  if (tcp === undefined || http === undefined) return undefined;
  return { tcp: Number(tcp), http: Number(http) };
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
    remove: () => fs.rm(dir, { recursive: true, force: true }),
  };
}

type Files = Awaited<ReturnType<typeof createFiles>>;

/** What every bridge runs with: free loopback ports, no services, its own files. */
function command(files: Files, { args = [], env }: BridgeOptions) {
  return {
    script: CLI,
    args: [
      ...['--tcp-host', '127.0.0.1', '--tcp-port', '0'],
      ...['--http-host', '127.0.0.1', '--http-port', '0'],
      ...['--no-playwright', '--no-mcp'],
      ...['--config', files.configFile],
      ...['--bridge-log', files.logFile],
      ...args,
    ],
    env: bridgeEnv(env),
  };
}

async function launch(files: Files, options: BridgeOptions): Promise<BridgeProcess> {
  const server = await startProcess({
    name: 'The bridge',
    ...command(files, options),
    ready: readyPorts,
  });
  return {
    url: `http://127.0.0.1:${server.ready.http}`,
    tcpPort: server.ready.tcp,
    configFile: files.configFile,
    logFile: files.logFile,
    restart: async ({ keepHttpPort = false } = {}) => {
      await server.stop();
      // The last of two same flags wins over the harness's free port.
      const port = keepHttpPort ? ['--http-port', String(server.ready.http)] : [];
      return launch(files, { ...options, args: [...(options.args ?? []), ...port] });
    },
    terminate: () => server.stop(),
    stop: async () => {
      await server.stop();
      await files.remove();
    },
  };
}

/**
 * Starts the built bridge on free loopback ports, without Playwright and MCP, with a config file
 * and a log of its own. Native input is the real one: tests must never call `/input/*`.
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
