import type http from 'node:http';
import type { Duplex } from 'node:stream';
import type { ServiceRoute } from '../../common/net/service-route.js';

/**
 * Answers a failure in the HTTP server's error format (docs/usage/http-api.md#errors). The server
 * owns that format; what it passes through only hands it the error.
 */
export type FailRequest = (error: unknown) => void;

interface RouteBase extends Pick<ServiceRoute, 'path'> {
  /** For log lines and errors, for example `playwright`. */
  readonly name: string;
  /**
   * Sends the request on and its answer back. May throw before anything is sent; a later failure
   * before the answer's head goes to `fail`.
   *
   * The server destroys `res` when it stops. The route must release everything it opened for the
   * request when `res` closes: nothing else tells it that the server is stopping.
   */
  forward(req: http.IncomingMessage, res: http.ServerResponse, url: URL, fail: FailRequest): void;
}

/** A route clients reach with plain requests only (Playwright MCP). */
export interface HttpPassThroughRoute extends RouteBase {
  readonly scheme: 'http';
}

/** A route clients reach with a WebSocket (the Playwright server); plain requests go on too. */
export interface WsPassThroughRoute extends RouteBase {
  readonly scheme: 'ws';
  /**
   * Turns a WebSocket handshake into a tunnel. May throw before anything is sent; a failure
   * before the tunnel is up goes to `fail`.
   *
   * The server owns `socket` and destroys it when it stops. The route must release everything it
   * opened for the tunnel when `socket` closes, also before the tunnel is up: nothing else tells it
   * that the server is stopping.
   */
  upgrade(
    req: http.IncomingMessage,
    socket: Duplex,
    head: Buffer,
    url: URL,
    fail: FailRequest,
  ): void;
}

/**
 * A path the HTTP server passes through to a service instead of answering it, with what does so
 * bound to it: the server can only forward a request to the route it matched, and only a `ws`
 * route takes a WebSocket handshake.
 */
export type PassThroughRoute = HttpPassThroughRoute | WsPassThroughRoute;

/**
 * Paths the HTTP server passes through instead of answering (docs/usage/playwright-mcp.md). The
 * server matches a path and checks access (docs/usage/security.md#host-and-origin) before it calls
 * the route.
 */
export interface PassThrough {
  /** Every route, for the log lines at start. */
  readonly routes: readonly PassThroughRoute[];
  /** The route for a request path, `undefined` if it isn't one of them. */
  match(pathname: string): PassThroughRoute | undefined;
}
