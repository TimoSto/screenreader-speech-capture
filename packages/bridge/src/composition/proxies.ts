import type { ProxyRoute } from '../adapters/in/http/proxy/service-proxy.js';
import type { ServiceReachability } from '../application/ports/in/service-reachability.js';
import { SERVICE_NAMES, SERVICE_TITLES } from '../domain/child-service.js';
import { SERVICE_ROUTES } from '../adapters/in/http/proxy/service-routes.js';

export function proxyRoutes(services: ServiceReachability): ProxyRoute[] {
  return SERVICE_NAMES.map((name) => ({
    name: SERVICE_TITLES[name],
    ...SERVICE_ROUTES[name],
    target: () => services.reachability(name),
  }));
}
