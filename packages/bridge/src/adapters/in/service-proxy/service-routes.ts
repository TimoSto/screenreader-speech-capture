import type { ServiceReachability } from '../../../application/ports/in/service-reachability.js';
import { SERVICE_NAMES, SERVICE_TITLES, type ServiceName } from '../../../domain/child-service.js';
import { SERVICE_ROUTES } from '../../common/net/service-route.js';
import type { ProxyRoute } from './service-proxy.js';

/**
 * The path on each child service the proxy sends its requests to: the Playwright server's
 * WebSocket at `/`, MCP's streamable HTTP at `/mcp`. Their paths on the bridge are
 * `SERVICE_ROUTES` (`adapters/common/net/service-route.ts`).
 */
const UPSTREAM_PATHS: Readonly<Record<ServiceName, string>> = {
  playwright: '/',
  mcp: '/mcp',
};

/**
 * The proxy's route for every child service: its path on the bridge, its path upstream, and where
 * it runs, asked of `services` at each request.
 */
export function serviceRoutes(services: ServiceReachability): ProxyRoute[] {
  return SERVICE_NAMES.map((name) => ({
    name: SERVICE_TITLES[name],
    ...SERVICE_ROUTES[name],
    upstreamPath: UPSTREAM_PATHS[name],
    target: () => services.reachability(name),
  }));
}
