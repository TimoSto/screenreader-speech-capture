import type * as Shared from '@screenreader-speech-capture/shared';
import { API_PREFIX } from '@screenreader-speech-capture/shared';
import { schemaName, specRoutes } from '@screenreader-speech-capture/shared/openapi-routes';
import { describe, expect, it, vi } from 'vitest';
import { createBridgeApi } from './bridge-api.js';

// Every call of the BFF goes to an endpoint of the spec and reads its answer with a schema the
// spec names for it. The bridge's routes are checked against the spec in
// packages/bridge/test/request-contract.test.ts.

interface Use {
  route: string;
  /** The schema the BFF read the answer with, none for a request that reads no body. */
  schema: string | undefined;
}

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

/** Makes each call against a bridge that answers `{}`, and records every request. */
async function uses(): Promise<Use[]> {
  const recorded: Use[] = [];
  const fetch = ((input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    latest = {
      route: `${init?.method ?? 'GET'} ${url.pathname.slice(API_PREFIX.length)}`,
      schema: undefined,
    };
    recorded.push(latest);
    return Promise.resolve(
      new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }),
    );
  }) as typeof globalThis.fetch;
  const api = createBridgeApi('http://bridge', fetch);
  const keys = ['Tab'];
  const calls: (() => Promise<unknown>)[] = [
    () => api.status(),
    () => api.sessions(),
    () => api.startSession({ name: 'x' }),
    () => api.endSession(1),
    () => api.deleteSession(1),
    () => api.clearSpeech('none'),
    () => api.clearSpeech(null),
    () => api.config('active'),
    () => api.configOverrides(),
    () => api.updateConfig({}),
    () => api.pressKeys(keys),
    () => api.captureKeys(keys, {}, new AbortController().signal),
    () => api.addMarker('x'),
    () => api.speech(null, { since: null, limit: null }),
    () => api.openSpeechStream(null, null, new AbortController().signal),
  ];
  for (const call of calls) await call().catch(() => undefined);
  return recorded;
}

describe('the UI server and the OpenAPI spec', () => {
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
    // Ending a session only needs the effect: `endSession` leaves the answer (`EndSessionResponse`) unread.
    expect(unread).toEqual(['POST /sessions/end']);
  });
});
