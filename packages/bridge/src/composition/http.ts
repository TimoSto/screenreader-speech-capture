import { hostname } from 'node:os';
import { HttpServer } from '../adapters/in/http/http-server.js';
import { createUiMount, type UiMount } from '../adapters/in/http/ui-mount.js';
import type { BridgeLog } from '../adapters/out/log/bridge-log.js';
import type { ServiceReachability } from '../application/ports/in/service-reachability.js';
import { proxyRoutes } from './proxies.js';
import type { TestSeams } from './test-seams.js';

/** The driving ports the API calls. */
type ApiPorts = Pick<
  ConstructorParameters<typeof HttpServer>[0],
  'speech' | 'waits' | 'status' | 'config' | 'sessions' | 'input' | 'captures' | 'focus'
>;

interface HttpOptions {
  ports: ApiPorts;
  /** The child services, passed through on their own paths. */
  childServices: ServiceReachability;
  seams: Pick<TestSeams, 'uiDir' | 'ssePingMs'>;
  log: BridgeLog;
}

/** The web UI shipped with the package: `ui/` next to the bundled `cli.mjs` (`dist/ui`). */
const SHIPPED_UI_DIR = new URL('./ui/', import.meta.url);

/** The HTTP server with the API, the child services' proxies and, if it is there, the web UI. */
export function buildHttp(options: HttpOptions): { http: HttpServer; ui: UiMount | undefined } {
  const { seams, log } = options;
  const ui = createUiMount(seams.uiDir ?? SHIPPED_UI_DIR, log.for('web-ui'));
  const http = new HttpServer({
    ...options.ports,
    logger: log.for('http-api'),
    hostnames: [hostname()],
    proxies: proxyRoutes(options.childServices),
    ...(ui ? { ui: ui.handler } : {}),
    ...(seams.ssePingMs === undefined ? {} : { pingMs: seams.ssePingMs }),
  });
  return { http, ui };
}
