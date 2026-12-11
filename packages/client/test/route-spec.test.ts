import type * as Shared from '@screenreader-speech-capture/shared';
import { API_PREFIX } from '@screenreader-speech-capture/shared';
import { schemaName, specRoutes } from '@screenreader-speech-capture/shared/openapi-routes';
import { describe, expect, it, vi } from 'vitest';
import { SystemClock } from '../src/adapters/out/clock/system-clock.js';
import { FetchBridgeApi } from '../src/adapters/out/http/fetch-bridge-api.js';
import { readAll } from './fakes.js';

// Every call of the client goes to an endpoint of the spec and reads its answer with a schema the
// spec names for it. The bridge's routes are checked against the spec in
// packages/bridge/test/request-contract.test.ts.

let latest: Use | undefined;
vi.mock('@screenreader-speech-capture/shared', async (importOriginal) => {
  const original = await importOriginal<typeof Shared>();
  return {
    ...original,
    checkDto: (schema: never, value: unknown) => {
      const name = schemaName(schema);
      if (latest && name !== 'AnyErrorBody') latest.schema = name;
      return original.checkDto(schema, value);
    },
  };
});

interface Use {
  route: string;
  /** The schema the client read the answer with, none for a request that reads no body. */
  schema: string | undefined;
}

/**
 * Makes each kind of call against a bridge that answers `{}` (the call then rejects, after it
 * checked the answer's schema), and records every request with the schema its answer was read with.
 */
async function uses(): Promise<Use[]> {
  const recorded: Use[] = [];
  const fetch = ((input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    latest = {
      route: `${init?.method ?? 'GET'} ${url.pathname.slice(API_PREFIX.length)}`,
      schema: undefined,
    };
    recorded.push(latest);
    // `endSession(id)` looks at the current session first.
    const body =
      latest.route === 'GET /sessions' ? { sessions: [], currentId: 1, outsideEntries: 0 } : {};
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
  }) as typeof globalThis.fetch;
  const api = new FetchBridgeApi({
    baseUrl: () => Promise.resolve('http://vm:5151'),
    fetch,
    clock: new SystemClock(),
  });
  const point = { x: 1, y: 1 };
  const calls: (() => Promise<unknown>)[] = [
    () => api.status(),
    () => readAll(api.readSpeech({ since: 0 })),
    () => api.clear(),
    () => api.mark('x', 'info'),
    () => api.latestMarker('x'),
    () => api.startSession({ name: 'x' }),
    () => api.endSession(),
    () => api.endSession(1),
    () => api.deleteSession(1),
    () => api.listSessions(),
    () => api.click(point),
    () => api.pressKeys({ keys: 'Tab' }),
    () => api.focusWindow({ target: 'playwright' }),
    () => api.captureClick({ ...point, capture: {} }),
    () => api.captureKeys({ keys: 'Tab', capture: {} }),
  ];
  for (const call of calls) await call().catch(() => undefined);
  return recorded;
}

describe('the client and the OpenAPI spec', () => {
  it('call endpoints the spec has and read the answer with a schema it names', async () => {
    const routes = new Map(specRoutes().map((r) => [`${r.method} ${r.path}`, r.answers]));
    for (const { route, schema } of await uses()) {
      expect(routes.has(route), `${route} is not in the spec`).toBe(true);
      if (schema !== undefined) expect(routes.get(route), route).toContain(schema);
    }
  });

  it('read the answer of every JSON endpoint it calls', async () => {
    const used = await uses();
    const unread = specRoutes()
      .filter((r) => r.answers.length > 0)
      .map((r) => `${r.method} ${r.path}`)
      .filter((route) => used.some((u) => u.route === route))
      .filter((route) => !used.some((u) => u.route === route && u.schema !== undefined));
    expect(unread).toEqual([]);
  });
});
