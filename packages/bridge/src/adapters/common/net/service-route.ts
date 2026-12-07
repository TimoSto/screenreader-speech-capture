import { PLAYWRIGHT_MCP_PATH, PLAYWRIGHT_PATH } from '@screenreader-speech-capture/shared';
import type { ServiceName } from '../../../domain/child-service.js';

/**
 * Where a child service is reached on the bridge's HTTP port: the proxy serves it there, and the
 * ready summary names it.
 */
export interface ServiceRoute {
  /** The path on the bridge, for example `/playwright`. Matched exactly; the query is kept. */
  readonly path: string;
  /** `ws`: clients connect with a WebSocket (the Playwright server); `http`: plain requests. */
  readonly scheme: 'ws' | 'http';
}

/**
 * Each child service's route on the bridge's HTTP port (docs/usage/playwright-mcp.md). Here, not in
 * the proxy, because a driven adapter (the ready summary) names them too.
 */
export const SERVICE_ROUTES: Readonly<Record<ServiceName, ServiceRoute>> = {
  playwright: { path: PLAYWRIGHT_PATH, scheme: 'ws' },
  mcp: { path: PLAYWRIGHT_MCP_PATH, scheme: 'http' },
};
