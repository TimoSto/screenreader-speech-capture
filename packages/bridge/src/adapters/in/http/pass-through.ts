import type http from 'node:http';
import type { Duplex } from 'node:stream';
import type { ServiceRoute } from '../../common/net/service-route.js';

/** A path the HTTP server passes through to a service instead of answering it. */
export interface PassThroughRoute extends ServiceRoute {
  /** For log lines and errors, for example `playwright`. */
  readonly name: string;
}

/**
 * The child services' proxy as the HTTP server sees it (docs/usage/playwright-mcp.md). The server
 * matches a path and checks access (docs/usage/security.md#host-and-origin) before it calls
 * {@link forward} or {@link upgrade}; `adapters/in/service-proxy` makes one.
 */
export interface PassThrough<R extends PassThroughRoute = PassThroughRoute> {
  /** Every route, for the log lines at start. */
  readonly routes: readonly R[];
  /** The route for a request path, `undefined` if it isn't one of the services. */
  match(pathname: string): R | undefined;
  /**
   * Sends the request on and its answer back. May throw an `AppError` before anything is sent;
   * later failures it answers itself.
   */
  forward(route: R, req: http.IncomingMessage, res: http.ServerResponse, url: URL): void;
  /** Turns a WebSocket handshake for a `ws` route into a tunnel; answers its failures itself. */
  upgrade(route: R, req: http.IncomingMessage, socket: Duplex, head: Buffer, url: URL): void;
  /** Ends the open tunnels: the server is stopping. */
  closeTunnels(): void;
}
