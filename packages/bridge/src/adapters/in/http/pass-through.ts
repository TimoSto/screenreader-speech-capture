import type http from 'node:http';
import type { Duplex } from 'node:stream';

/**
 * Answers a failure in the HTTP server's error format (docs/usage/http-api.md#errors). The server
 * owns that format; what it passes through only hands it the error.
 */
export type FailRequest = (error: unknown) => void;

/**
 * A path the HTTP server passes through to a service instead of answering it, with what does so
 * bound to it: the server can only forward a request to the route it matched. Clients reach it with
 * a WebSocket; plain requests go on too.
 */
export interface PassThroughRoute {
  /** The path on the bridge, for example `/playwright`. Matched exactly; the query is kept. */
  readonly path: string;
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
 * Paths the HTTP server passes through instead of answering (docs/usage/playwright-server.md). The
 * server matches a path and checks access (docs/usage/security.md#host-and-origin) before it calls
 * the route.
 */
export interface PassThrough {
  /** Every route, for the log lines at start. */
  readonly routes: readonly PassThroughRoute[];
  /** The route for a request path, `undefined` if it isn't one of them. */
  match(pathname: string): PassThroughRoute | undefined;
}
