import { once } from 'node:events';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { startProcess } from './process.js';

/** The standalone server (adapter-node) of the web UI that ships in the bridge package. */
const SERVER = fileURLToPath(new URL('../../packages/bridge/dist/ui/index.js', import.meta.url));

/** adapter-node variables of the developer's shell that would change the server. */
const INHERITED = [
  'SR_UI_SOCKET_PATH',
  'SR_UI_PROTOCOL_HEADER',
  'SR_UI_HOST_HEADER',
  'SR_UI_PORT_HEADER',
  'LISTEN_PID',
  'LISTEN_FDS',
];

export interface UiServer {
  /** Origin of the UI's server; the app is under `/ui/`. */
  readonly url: string;
  stop(): Promise<void>;
}

export interface UiServerOptions {
  /** The address the server listens on and the browser opens. Default: loopback. */
  host?: string;
  /** Default: a free one. */
  port?: number;
}

/** A port of `host` that was free a moment ago. */
export async function freePort(host: string): Promise<number> {
  const server = net.createServer().listen(0, host);
  await once(server, 'listening');
  const { port } = server.address() as net.AddressInfo;
  server.close();
  await once(server, 'close');
  return port;
}

/**
 * Starts the built UI on its own, with its BFF calling the bridge at `bridgeUrl`. Unlike the UI the
 * bridge mounts, it doesn't count a page opened on this machine as local, so the log is not hidden
 * from the accessibility tree (docs/usage/web-ui.md#accessibility-of-the-ui-itself).
 */
export async function startUiServer(
  bridgeUrl: string,
  { host = '127.0.0.1', port: wanted }: UiServerOptions = {},
): Promise<UiServer> {
  // The port is chosen before the start: the server needs its own origin (`SR_UI_ORIGIN`) for
  // SvelteKit's CSRF check over plain HTTP.
  const port = wanted ?? (await freePort(host));
  const url = `http://${net.isIPv6(host) ? `[${host}]` : host}:${port}`;
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !INHERITED.includes(name)),
  );
  const server = await startProcess({
    name: 'The UI server',
    script: SERVER,
    env: {
      ...env,
      SR_UI_HOST: host,
      SR_UI_PORT: String(port),
      SR_UI_ORIGIN: url,
      SR_BRIDGE_API_URL: bridgeUrl,
      // Seconds to wait for open requests (the speech stream) before closing them.
      SR_UI_SHUTDOWN_TIMEOUT: '1',
    },
    ready: (output) => (output.includes('Listening on') ? true : undefined),
  });
  return {
    url,
    stop: async () => {
      await server.stop();
    },
  };
}
