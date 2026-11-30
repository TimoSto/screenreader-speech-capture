import { once } from 'node:events';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { startProcess } from './process.js';

/** The standalone server (adapter-node) of the web UI that ships in the bridge package. */
const SERVER = fileURLToPath(new URL('../../packages/bridge/dist/ui/index.js', import.meta.url));

/** adapter-node variables of the developer's shell that would change the server. */
const INHERITED = [
  'SOCKET_PATH',
  'PROTOCOL_HEADER',
  'HOST_HEADER',
  'PORT_HEADER',
  'LISTEN_PID',
  'LISTEN_FDS',
];

export interface UiServer {
  /** Origin of the UI's server; the app is under `/ui/`. */
  readonly url: string;
  stop(): Promise<void>;
}

/** A loopback port that was free a moment ago. */
async function freePort(): Promise<number> {
  const server = net.createServer().listen(0, '127.0.0.1');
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
export async function startUiServer(bridgeUrl: string): Promise<UiServer> {
  // The port is chosen before the start: the server needs its own origin (`ORIGIN`) for
  // SvelteKit's CSRF check over plain HTTP.
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !INHERITED.includes(name)),
  );
  const server = await startProcess({
    name: 'The UI server',
    script: SERVER,
    env: {
      ...env,
      HOST: '127.0.0.1',
      PORT: String(port),
      ORIGIN: url,
      SR_BRIDGE_API_URL: bridgeUrl,
      // Seconds to wait for open requests (the speech stream) before closing them.
      SHUTDOWN_TIMEOUT: '1',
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
