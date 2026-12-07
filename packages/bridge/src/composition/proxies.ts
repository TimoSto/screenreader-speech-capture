import { SERVICE_ROUTES } from '../adapters/common/net/service-route.js';
import type { ProxyRoute } from '../adapters/in/service-proxy/service-proxy.js';
import { UPSTREAM_PATHS } from '../adapters/in/service-proxy/service-routes.js';
import type { ServiceReachability } from '../application/ports/in/service-reachability.js';
import { SERVICE_NAMES, SERVICE_TITLES } from '../domain/child-service.js';

export function proxyRoutes(services: ServiceReachability): ProxyRoute[] {
  return SERVICE_NAMES.map((name) => ({
    name: SERVICE_TITLES[name],
    ...SERVICE_ROUTES[name],
    upstreamPath: UPSTREAM_PATHS[name],
    target: () => services.reachability(name),
  }));
}
