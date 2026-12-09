import type { BridgeApi } from '#lib/server/bridge-api.js';

/**
 * A bridge API with only `methods`; any other call rejects, so a test notices a route asking for
 * more than it should.
 */
export function bridgeWith(methods: Partial<BridgeApi>): BridgeApi {
  return new Proxy(methods, {
    get(target, name: string) {
      return (
        target[name as keyof BridgeApi] ??
        (() => Promise.reject(new Error(`Unexpected bridge call: ${name}`)))
      );
    },
  }) as BridgeApi;
}

export interface RouteCall {
  bridge: BridgeApi;
  /** The request's url, relative to `http://ui`. Default: `/ui/api`. */
  url?: string;
  /** What the request carries; a `body` that is not a string is sent as JSON. */
  init?: Omit<RequestInit, 'body'> & { body?: unknown };
  /** The route params, as the matchers hand them over (`id` as a number). */
  params?: Record<string, unknown>;
}

/**
 * Calls a `+server.ts` handler with the parts of a SvelteKit request event the routes use. A
 * refusal (`error()`) rejects with SvelteKit's `HttpError` (`status`, `body`).
 */
export async function callRoute(
  handler: (event: never) => Response | Promise<Response>,
  { bridge, url = '/ui/api', init = {}, params = {} }: RouteCall,
): Promise<Response> {
  const { body, ...rest } = init;
  const request = new Request(new URL(url, 'http://ui'), {
    ...rest,
    body: body === undefined || typeof body === 'string' ? body : JSON.stringify(body),
  });
  const event = { url: new URL(request.url), request, params, locals: { bridge, local: false } };
  return handler(event as never);
}

/** SvelteKit's `HttpError`, as `error()` throws it. */
export interface Refusal {
  status: number;
  body: App.Error;
}

/** What a route refused with; fails if it answered instead. */
export async function refusalOf(call: Promise<Response>): Promise<Refusal> {
  const answer = await call.then(
    (response) => response,
    (error: unknown) => error,
  );
  if (answer instanceof Response) throw new Error(`The route answered ${answer.status}`);
  return answer as Refusal;
}
