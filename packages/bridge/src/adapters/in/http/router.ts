import type http from 'node:http';
import { AppError } from '../../../domain/errors.js';
import { type BodySchema, checkQuery, jsonBody, requireNoBody } from './request.js';

export interface RequestContext {
  req: http.IncomingMessage;
  res: http.ServerResponse;
  url: URL;
}

/** What a route reads from a request. Anything else is `INVALID_REQUEST`; `{}` takes nothing. */
export interface Accepts {
  /** Query parameter names. Default: none. */
  query?: readonly string[];
  /** The fields of the JSON body. Default: the request must have no body. */
  body?: BodySchema;
}

export interface RouteContext extends RequestContext {
  /** The checked JSON body of a route that accepts one, `undefined` for the others. */
  body: Record<string, unknown> | undefined;
}

export type Handler = (context: RouteContext) => void | Promise<void>;

interface Route {
  method: string;
  /** Without the prefix. */
  path: string;
  accepts: Accepts;
  handler: Handler;
}

/**
 * Exact-path router: method + path → handler. Anything else is `NOT_FOUND`. Paths passed to
 * `add` are relative to `prefix`; `find` takes the full path. The handler only runs for a request
 * with nothing but what its route accepts (docs/usage/http-api.md#requests).
 */
export class Router {
  readonly #routes = new Map<string, Route>();

  readonly #prefix: string;

  constructor(prefix = '') {
    this.#prefix = prefix;
  }

  add(method: string, path: string, accepts: Accepts, handler: Handler): this {
    this.#routes.set(`${method} ${this.#prefix}${path}`, { method, path, accepts, handler });
    return this;
  }

  find(method: string, path: string): (context: RequestContext) => Promise<void> {
    const route = this.#routes.get(`${method} ${path}`);
    if (!route) {
      // The path only: a query can hold speech text. `details.endpoint` tells this 404 apart from
      // one for a session or window (docs/usage/http-api.md#errors).
      const endpoint = `${method} ${path}`;
      throw new AppError('NOT_FOUND', `Unknown endpoint ${endpoint}`, { endpoint });
    }
    const { accepts, handler } = route;
    return async (context) => {
      checkQuery(context.url, accepts.query ?? []);
      let body: RouteContext['body'];
      if (accepts.body) body = await jsonBody(context.req, accepts.body);
      else await requireNoBody(context.req);
      await handler({ ...context, body });
    };
  }

  /** Every route with what it accepts. */
  list(): Pick<Route, 'method' | 'path' | 'accepts'>[] {
    return [...this.#routes.values()].map(({ method, path, accepts }) => ({
      method,
      path,
      accepts,
    }));
  }
}
