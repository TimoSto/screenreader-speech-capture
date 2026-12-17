import type http from 'node:http';
import { AppError } from '../../../domain/errors.js';
import { checkQuery, jsonBody, type RequestBody, requireNoBody } from './request.js';

export interface RequestContext {
  req: http.IncomingMessage;
  res: http.ServerResponse;
  url: URL;
}

/** What a route reads from a request. Anything else is `INVALID_REQUEST`; `{}` takes nothing. */
export interface Accepts<T = unknown> {
  /** Query parameter names. Default: none. */
  query?: readonly string[];
  /** The JSON body (`typed`, `fieldsOnly`). Default: the request must have no body. */
  body?: RequestBody<T>;
}

export interface RouteContext<T> extends RequestContext {
  /** The checked JSON body of a route that accepts one, `undefined` for the others. */
  body: T;
}

export type Handler<T> = (context: RouteContext<T>) => void | Promise<void>;

interface Route {
  method: string;
  /** Without the prefix. */
  path: string;
  accepts: Accepts;
  /** Checks the request against `accepts`, then runs the handler. */
  run: (context: RequestContext) => Promise<void>;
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

  /** The handler's `body` has the type of `accepts.body`. */
  add<T>(
    method: string,
    path: string,
    accepts: Accepts<T> & { body: RequestBody<T> },
    handler: Handler<T>,
  ): this;
  add(
    method: string,
    path: string,
    accepts: Accepts & { body?: never },
    handler: Handler<undefined>,
  ): this;
  add<T>(method: string, path: string, accepts: Accepts<T>, handler: Handler<T | undefined>): this {
    const run = async (context: RequestContext) => {
      checkQuery(context.url, accepts.query ?? []);
      let body: T | undefined;
      if (accepts.body) body = await jsonBody(context.req, accepts.body);
      else await requireNoBody(context.req);
      await handler({ ...context, body });
    };
    this.#routes.set(`${method} ${this.#prefix}${path}`, { method, path, accepts, run });
    return this;
  }

  find(method: string, path: string): (context: RequestContext) => Promise<void> {
    const route = this.#routes.get(`${method} ${path}`);
    if (!route) {
      // The path only: a query can hold speech text. `details.endpoint` tells this 404 apart from
      // one for a session or window (docs/usage/http-api.md#errors).
      const endpoint = `${method} ${path}`;
      throw new AppError('not-found', `Unknown endpoint ${endpoint}`, { endpoint });
    }
    return route.run;
  }

  list(): Pick<Route, 'method' | 'path' | 'accepts'>[] {
    return [...this.#routes.values()].map(({ method, path, accepts }) => ({
      method,
      path,
      accepts,
    }));
  }
}
