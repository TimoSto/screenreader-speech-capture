import { describe, expect, it } from 'vitest';
import { CHILD_HOST } from '../adapters/shared/net/child-host.js';
import { DEFAULT_CONFIG, mergeConfig } from '../domain/config/index.js';
import { serviceSettings } from './service-settings.js';

describe('serviceSettings', () => {
  const config = mergeConfig(DEFAULT_CONFIG, {
    http: { host: '0.0.0.0' },
    playwright: { port: 3100, version: '1.66.0' },
    mcp: { port: 8900 },
  });

  it('runs every service on loopback, whatever the HTTP interface', () => {
    expect(serviceSettings('playwright', config)).toEqual({
      host: CHILD_HOST,
      port: 3100,
      version: '1.66.0',
    });
  });

  it('runs MCP in the bundled version', () => {
    expect(serviceSettings('mcp', config)).toEqual({
      host: '127.0.0.1',
      port: 8900,
      version: null,
    });
  });
});
