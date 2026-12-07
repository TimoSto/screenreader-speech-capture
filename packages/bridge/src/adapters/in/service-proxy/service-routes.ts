import type { ServiceName } from '../../../domain/child-service.js';

/**
 * The path on each child service the proxy sends its requests to: the Playwright server's
 * WebSocket at `/`, MCP's streamable HTTP at `/mcp`. Their paths on the bridge are
 * `SERVICE_ROUTES` (`adapters/common/net/service-route.ts`).
 */
export const UPSTREAM_PATHS: Readonly<Record<ServiceName, string>> = {
  playwright: '/',
  mcp: '/mcp',
};
