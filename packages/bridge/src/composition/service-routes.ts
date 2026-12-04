import { PLAYWRIGHT_MCP_PATH, PLAYWRIGHT_PATH } from '@screenreader-speech-capture/shared';
import type { ProxyRoute } from '../adapters/in/http/proxy/service-proxy.js';
import type { ServiceName } from '../domain/child-service.js';

/**
 * The child services' paths on the bridge's HTTP port (docs/usage/playwright-mcp.md): the
 * Playwright server's WebSocket at `/`, MCP's streamable HTTP at `/mcp`.
 */
export const SERVICE_ROUTES: Readonly<
  Record<ServiceName, Pick<ProxyRoute, 'path' | 'upstreamPath' | 'scheme'>>
> = {
  playwright: { path: PLAYWRIGHT_PATH, upstreamPath: '/', scheme: 'ws' },
  mcp: { path: PLAYWRIGHT_MCP_PATH, upstreamPath: '/mcp', scheme: 'http' },
};
