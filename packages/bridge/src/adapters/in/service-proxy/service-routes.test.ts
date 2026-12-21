import { describe, expect, it } from 'vitest';
import { serviceRoutes } from './service-routes.js';

describe('serviceRoutes', () => {
  it('routes the Playwright server, asking where it runs at each request', () => {
    let asked = 0;
    const routes = serviceRoutes({
      reachability: () => {
        asked++;
        return { port: 3000 };
      },
    });
    expect(routes.map(({ name, path, upstreamPath }) => ({ name, path, upstreamPath }))).toEqual([
      { name: 'Playwright server', path: '/playwright', upstreamPath: '/' },
    ]);
    expect(asked).toBe(0);
    expect(routes.map((route) => route.target())).toEqual([{ port: 3000 }]);
    expect(asked).toBe(1);
  });
});
