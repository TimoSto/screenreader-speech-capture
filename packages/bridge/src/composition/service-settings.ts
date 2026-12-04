import { CHILD_HOST } from '../adapters/shared/net/child-host.js';
import type { ServiceName, ServiceSettings } from '../domain/child-service.js';
import type { Config } from '../domain/config/index.js';

/** A service's settings from the config: the Playwright server in the configured version, MCP in the bundled one. */
export function serviceSettings(name: ServiceName, config: Config): ServiceSettings {
  if (name === 'playwright') {
    const { port, version } = config.playwright;
    return { host: CHILD_HOST, port, version };
  }
  return { host: CHILD_HOST, port: config.mcp.port, version: null };
}
