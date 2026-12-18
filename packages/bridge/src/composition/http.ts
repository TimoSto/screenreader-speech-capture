import { hostname } from 'node:os';
import { type HttpApiPorts, HttpServer } from '../adapters/in/http/http-server.js';
import { ServiceProxy } from '../adapters/in/service-proxy/service-proxy.js';
import { HttpWithUi } from '../adapters/in/web-ui/http-with-ui.js';
import { createUiMount } from '../adapters/in/web-ui/ui-mount.js';
import type { BridgeLog } from '../adapters/out/log/bridge-log.js';
import type { Listener } from '../application/ports/out/listener.js';
import type { Config } from '../domain/config/index.js';
import type { ServiceReachability } from '../application/ports/in/service-reachability.js';
import { serviceRoutes } from '../adapters/in/service-proxy/service-routes.js';
import type { RuntimeOptions } from './options.js';

interface HttpOptions {
  settings: Config['http'];
  ports: HttpApiPorts;
  /** The child services, passed through on their own paths. */
  childServices: ServiceReachability;
  runtime: Pick<RuntimeOptions, 'uiDir' | 'ssePingMs'>;
  log: BridgeLog;
}

/** The web UI shipped with the package: `ui/` next to the bundled `cli.mjs` (`dist/ui`). */
const SHIPPED_UI_DIR = new URL('./ui/', import.meta.url);

/**
 * The HTTP server with the API, the child services' proxies and, if it is there, the web UI
 * (`webUi`).
 */
export function buildHttp(options: HttpOptions): { http: Listener; webUi: boolean } {
  const { settings, runtime, log } = options;
  const ui = createUiMount(runtime.uiDir ?? SHIPPED_UI_DIR, log.for('web-ui'));
  const server = new HttpServer({
    ...options.ports,
    logger: log.for('http-api'),
    hostnames: [hostname()],
    passThrough: new ServiceProxy(serviceRoutes(options.childServices), log.for('service-proxy')),
    ...(ui ? { ui: ui.handler } : {}),
    ...(runtime.ssePingMs === undefined ? {} : { pingMs: runtime.ssePingMs }),
  });
  const http = new HttpWithUi(server, settings, ui);
  return { http, webUi: ui !== undefined };
}
