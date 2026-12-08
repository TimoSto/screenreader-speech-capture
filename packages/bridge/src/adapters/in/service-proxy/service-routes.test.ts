import { describe, expect, it } from 'vitest';
import type { ServiceName } from '../../../domain/child-service.js';
import { serviceRoutes } from './service-routes.js';

describe('serviceRoutes', () => {
  it('routes every child service to its upstream path, asking where it runs at each request', () => {
    const asked: ServiceName[] = [];
    const routes = serviceRoutes({
      reachability: (name) => {
        asked.push(name);
        return { port: name === 'playwright' ? 3000 : 8931 };
      },
    });
    expect(
      routes.map(({ name, path, scheme, upstreamPath }) => ({ name, path, scheme, upstreamPath })),
    ).toEqual([
      { name: 'Playwright server', path: '/playwright', scheme: 'ws', upstreamPath: '/' },
      { name: 'Playwright MCP', path: '/playwright-mcp', scheme: 'http', upstreamPath: '/mcp' },
    ]);
    expect(asked).toEqual([]);
    expect(routes.map((route) => route.target())).toEqual([{ port: 3000 }, { port: 8931 }]);
    expect(asked).toEqual(['playwright', 'mcp']);
  });
});
