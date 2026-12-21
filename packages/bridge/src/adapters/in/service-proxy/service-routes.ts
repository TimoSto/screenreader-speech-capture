import { PLAYWRIGHT_PATH } from '@screenreader-speech-capture/shared';
import type { ServiceReachability } from '../../../application/ports/in/service-reachability.js';
import { PLAYWRIGHT_TITLE } from '../../../domain/child-service.js';
import type { ProxyRoute } from './service-proxy.js';

/**
 * The proxy's routes: the Playwright server's WebSocket, on `PLAYWRIGHT_PATH` on the bridge and at
 * `/` on the server. Where it runs is asked of `service` at each request.
 */
export function serviceRoutes(service: ServiceReachability): ProxyRoute[] {
  return [
    {
      name: PLAYWRIGHT_TITLE,
      path: PLAYWRIGHT_PATH,
      upstreamPath: '/',
      target: () => service.reachability(),
    },
  ];
}
