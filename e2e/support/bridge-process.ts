import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ConfigPatchDto } from '@screenreader-speech-capture/shared';
import { startProcess } from './process.js';

/** The bundled CLI, as published. */
const CLI = fileURLToPath(new URL('../../packages/bridge/dist/cli.mjs', import.meta.url));

export interface BridgeOptions {
  /** More CLI flags, after the harness's own. */
  args?: readonly string[];
  /** What the config file holds at the start. Default: there is none. */
  config?: ConfigPatchDto;
}

export interface BridgeProcess {
  /** Origin of the HTTP API. */
  readonly url: string;
  /** Where the socket voice connects. */
  readonly tcpPort: number;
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

/** The environment without the developer's bridge settings (`SR_SPEECH_*`). */
function cleanEnv(): NodeJS.ProcessEnv {
  const entries = Object.entries(process.env).filter(([name]) => !name.startsWith('SR_SPEECH_'));
  return { ...Object.fromEntries(entries), NO_COLOR: '1' };
}

/**
 * Starts the built bridge on free loopback ports, without Playwright and MCP, with a config file
 * and a log of its own. Native input is the real one: tests must never call `/input/*`.
 */
export async function startBridge({
  args = [],
  config,
}: BridgeOptions = {}): Promise<BridgeProcess> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sr-speech-e2e-'));
  const removeDir = () => fs.rm(dir, { recursive: true, force: true });
  try {
    const configFile = path.join(dir, 'config.json');
    if (config) await fs.writeFile(configFile, JSON.stringify(config));
    const server = await startProcess({
      name: 'The bridge',
      script: CLI,
      args: [
        ...['--tcp-host', '127.0.0.1', '--tcp-port', '0'],
        ...['--http-host', '127.0.0.1', '--http-port', '0'],
        ...['--no-playwright', '--no-mcp'],
        ...['--config', configFile],
        ...['--bridge-log', path.join(dir, 'bridge.log')],
        ...args,
      ],
      env: cleanEnv(),
      ready: readyPorts,
    });
    return {
      url: `http://127.0.0.1:${server.ready.http}`,
      tcpPort: server.ready.tcp,
      stop: async () => {
        await server.stop();
        await removeDir();
      },
    };
  } catch (error) {
    await removeDir();
    throw error;
  }
}
