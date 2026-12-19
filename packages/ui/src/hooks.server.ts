import { LOCAL_HEADER } from '@screenreader-speech-capture/shared';
import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { bridgeApiFromEnv } from '#lib/server/bridge-from-env.js';
import { serverLog } from '#lib/server/log.js';

export const handle: Handle = ({ event, resolve }) => {
  // Set by the bridge on a request from its own machine, and removed from every other one.
  event.locals.local = event.request.headers.get(LOCAL_HEADER) === '1';
  // Built once per request and with its `fetch`, so routes and loads share one way to the bridge.
  event.locals.bridge = bridgeApiFromEnv(event.fetch);
  return refusedWrite(event) ?? resolve(event);
};

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Why a write to one of the BFF's routes is not taken. Such a route presses keys or changes the
 * bridge, and the BFF calls the API in its own name, so the API can't see that a foreign page
 * asked. The hosting bridge checks `Origin` itself; `vite dev` and a UI server on its own don't,
 * and SvelteKit's own CSRF check covers form bodies only, and none at all under `vite dev`.
 * A body has to be JSON, which no page can send across origins without a preflight; an `Origin`,
 * if any, has to be the UI's own (docs/usage/security.md#host-and-origin).
 */
function refusedWrite({ request, route, url }: Parameters<Handle>[0]['event']): Response | null {
  if (route.id?.startsWith('/api/') !== true || READS.has(request.method)) return null;
  const origin = request.headers.get('origin');
  if (origin !== null && origin !== url.origin) {
    return refusal(403, `Requests from origin "${origin}" are not allowed`);
  }
  const type = request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (request.body !== null && type !== 'application/json') {
    return refusal(415, 'The body has to be application/json');
  }
  return null;
}

/** As `error()` answers, which `handle` may not use for a route's request. */
const refusal = (status: number, message: string) => Response.json({ message }, { status });

/**
 * An unexpected error (`kind: 'unknown'`: not one thrown with `error()`, not SvelteKit's own such
 * as a 404) is one line in the bridge log; the browser keeps SvelteKit's generic answer. The line
 * names the path but never the query, which can hold speech text that must stay off the console
 * (docs/usage/operations.md#speech-text-stays-off-the-console).
 */
export const handleError: HandleServerError = ({ kind, error, event }) => {
  if (kind !== 'unknown') return;
  const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  serverLog().error(`${event.request.method} ${event.url.pathname}: ${reason}`);
};
