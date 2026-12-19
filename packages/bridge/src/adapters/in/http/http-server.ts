import { errorDetail } from '@screenreader-speech-capture/shared/rules';
import http from 'node:http';
import type net from 'node:net';
import type { Duplex } from 'node:stream';
import { API_PREFIX, API_VERSION, API_VERSION_HEADER } from '@screenreader-speech-capture/shared';
import type { GetStatus } from '../../../application/ports/in/get-status.js';
import type { ManageConfig } from '../../../application/ports/in/manage-config.js';
import type { ManageSessions } from '../../../application/ports/in/manage-sessions.js';
import type { CaptureInput } from '../../../application/ports/in/capture-input.js';
import type { FocusWindow } from '../../../application/ports/in/focus-window.js';
import type { SendNativeInput } from '../../../application/ports/in/send-native-input.js';
import type { ManageSpeech } from '../../../application/ports/in/manage-speech.js';
import type { WaitForSpeech } from '../../../application/ports/in/wait-for-speech.js';
import type { Logger } from '../../../application/ports/out/logger.js';
import type { Config } from '../../../domain/config/index.js';
import { AppError } from '../../../domain/errors.js';
import {
  type AccessOptions,
  accessFor,
  allowedHostsFor,
  checkAccess,
  isApiPath,
  surfaceOf,
} from './access.js';
import { listen } from '../../common/net/listen.js';
import { describeListener } from '../../common/net/reachable-urls.js';
import { sendError, sendSocketError } from './errors.js';
import type { PassThrough, PassThroughRoute } from './pass-through.js';
import { Router } from './router.js';
import type { UiHandler } from './ui-handler.js';
import { configRoutes } from './routes/config-routes.js';
import { inputRoutes } from './routes/input-routes.js';
import { sessionRoutes } from './routes/session-routes.js';
import { speechRoutes } from './routes/speech-routes.js';
import { statusRoutes } from './routes/status-routes.js';
import { SseHub } from './sse/sse-hub.js';

export type HttpSettings = Config['http'];

/** The driving ports the API calls. */
export interface HttpApiPorts {
  speech: ManageSpeech;
  waits: WaitForSpeech;
  status: GetStatus;
  config: ManageConfig;
  sessions: ManageSessions;
  input: SendNativeInput;
  /** Native input that records the speech it causes (`capture`). */
  captures: CaptureInput;
  /** Brings a browser window the bridge started to the front. */
  focus: FocusWindow;
}

/** The API's ports, the logger and what the server hosts beside the API. */
interface HttpServerDeps extends HttpApiPorts {
  logger: Logger;
  /** Interval of the SSE `: ping` comment. Default 15 s. */
  pingMs?: number;
  /** This machine's names, accepted as `Host` like `localhost`. Default: none. */
  hostnames?: readonly string[];
  /**
   * Child services passed through on their own paths (docs/usage/playwright-mcp.md). Default: none.
   */
  passThrough?: PassThrough;
  /** The web UI, for everything outside the API and the proxied paths. Default: none (404). */
  ui?: UiHandler;
}

/** How long `stop()` waits for open requests before it closes their connections. */
const CLOSE_GRACE_MS = 1000;

/** Bytes an SSE stream may hold for a client that stopped reading before it is closed. */
const SSE_MAX_BUFFERED_BYTES = 1024 * 1024;

/**
 * Only a WebSocket handshake is an upgrade for the bridge. A client may ask for any other protocol
 * (`h2c`) and gets the normal answer (RFC 9110 §7.8: a server may ignore the header). Node knows
 * the option since 22.21 and 24.9, an older one ignores it; `@types/node` doesn't have it yet.
 */
const SERVER_OPTIONS: http.ServerOptions & {
  shouldUpgradeCallback: (req: http.IncomingMessage) => boolean;
} = { shouldUpgradeCallback: isWebSocketUpgrade };

/**
 * Driving adapter for the REST + SSE API (docs/usage/http-api.md), on plain `node:http`. It also
 * hosts the bridge's other driving adapters on its port: the child services' proxy and the web UI.
 * It owns what they share: the socket, the access rules and the error format. Its address is set
 * at start; a new one takes effect on the next start of the bridge.
 */
export class HttpServer {
  #server: http.Server | null = null;
  readonly #upgradeSockets = new Set<Duplex>();
  /** The open answers of passed-through requests; MCP's event stream stays open for long. */
  readonly #passedThrough = new Set<http.ServerResponse>();
  #allowedHosts: readonly string[] = [];
  readonly #router = new Router(API_PREFIX);
  readonly #sse: SseHub;

  readonly #deps: HttpServerDeps;

  constructor(deps: HttpServerDeps) {
    this.#deps = deps;

    this.#sse = new SseHub({
      pingMs: deps.pingMs ?? 15_000,
      maxBufferedBytes: SSE_MAX_BUFFERED_BYTES,
    });
    speechRoutes(this.#router, { ...deps, sse: this.#sse });
    statusRoutes(this.#router, deps);
    configRoutes(this.#router, deps);
    sessionRoutes(this.#router, deps);
    inputRoutes(this.#router, deps);
  }

  routes(): ReturnType<Router['list']> {
    return this.#router.list();
  }

  /** Starts listening. Resolves with the bound port (useful with port 0). */
  async start(settings: HttpSettings): Promise<number> {
    if (this.#server) throw new Error('HTTP server is already running');
    const server = http.createServer(SERVER_OPTIONS, (req, res) =>
      this.#dispatch(server, req, res),
    );
    server.on('upgrade', (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
      // Node takes its own `error` listener off the socket before this event. Without one, a
      // client that resets the connection would be an uncaught exception and end the bridge.
      socket.on('error', (error) => this.#deps.logger.debug(`upgrade: ${error.message}`));
      // A socket that went through this listener is no longer one of the server's HTTP
      // connections (`closeAllConnections` skips it). Track it so `stop()` can destroy it.
      this.#upgradeSockets.add(socket);
      socket.once('close', () => this.#upgradeSockets.delete(socket));
      if (isWebSocketUpgrade(req)) {
        this.#upgrade(req, socket, head);
        return;
      }
      // Only a Node without `shouldUpgradeCallback` gets here: it hands over every request with an
      // `Upgrade` header. The client gets the normal answer, but a body it sent is lost.
      const res = new http.ServerResponse(req);
      res.assignSocket(socket as net.Socket);
      res.setHeader('connection', 'close');
      res.once('finish', () => socket.end());
      delete req.headers.upgrade;
      this.#dispatch(server, req, res);
    });
    const port = await listen(server, settings.host, settings.port);
    server.on('error', (error) => this.#deps.logger.error(`HTTP server error: ${error.message}`));
    this.#server = server;
    this.#allowedHosts = allowedHostsFor(settings);
    // `debug` only: the ready summary (adapters/out/log/ready-summary.ts) logs the same URLs.
    // On 0.0.0.0 these lines name the addresses clients can use
    // (docs/usage/operations.md#line-format).
    this.#deps.logger.debug(`listening on ${describeListener('http', settings.host, port)}`);
    if (this.#deps.ui) {
      this.#deps.logger.debug(`web UI at ${describeListener('http', settings.host, port)}`);
    }
    for (const route of this.#deps.passThrough?.routes ?? []) {
      const at = describeListener(route.scheme, settings.host, port, route.path);
      this.#deps.logger.debug(`${route.name} at ${at}`);
    }
    return port;
  }

  /**
   * Stops accepting connections, ends the SSE streams, breaks off what is passed through and waits
   * briefly for the other open requests before it closes their connections.
   */
  async stop(): Promise<void> {
    const server = this.#server;
    if (!server) return;
    this.#server = null;
    const closed = new Promise<void>((resolve) => server.close(() => resolve()));
    this.#sse.close();
    // Upgraded sockets still count as the server's connections, so `close` waits for them. Every
    // one is tracked here (tunnels too): the proxy ends its upstream when the client socket closes.
    for (const socket of this.#upgradeSockets) socket.destroy();
    // Not given the grace period: the services are stopped next, and that must not wait for an
    // event stream that never ends on its own.
    for (const res of this.#passedThrough) res.destroy();
    server.closeIdleConnections();
    const force = setTimeout(() => server.closeAllConnections(), CLOSE_GRACE_MS);
    await closed;
    clearTimeout(force);
    this.#deps.logger.info('stopped listening');
  }

  #dispatch(server: http.Server, req: http.IncomingMessage, res: http.ServerResponse): void {
    // Once the server is stopping, a response that finishes (a 503 for a pending wait, an
    // ended SSE stream) also ends its keep-alive connection, so it doesn't have to be forced.
    res.once('finish', () => {
      if (this.#server !== server) req.socket.end();
    });
    // `handle` answers every error itself. This catch is the last line of defence: a rejection
    // here would be unhandled and end the process.
    this.#handle(req, res).catch((error: unknown) => {
      this.#deps.logger.error(`request failed: ${errorDetail(error)}`);
      res.destroy();
    });
  }

  async #handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const method = req.method ?? 'GET';
    let path = '(invalid URL)';
    // Path only: the query can hold speech text (`wait?contains=`), which must stay off the
    // console (feedback loop, docs/usage/operations.md#logging).
    res.on('finish', () => this.#deps.logger.debug(`${method} ${path} → ${res.statusCode}`));
    try {
      const url = parseUrl(req.url);
      path = url.pathname;
      // On every API answer, errors and streams included: the client checks it on each one.
      if (isApiPath(url.pathname)) res.setHeader(API_VERSION_HEADER, API_VERSION);
      const route = this.#deps.passThrough?.match(url.pathname);
      const isUiData = (pathname: string) => this.#deps.ui?.isDataPath(pathname) ?? false;
      this.#checkAccess(req, accessFor(surfaceOf(url.pathname, route !== undefined, isUiData)));
      if (route) this.#passThrough(route, req, res, url);
      else if (this.#deps.ui && !isApiPath(url.pathname)) await this.#deps.ui.handle(req, res);
      else await this.#router.find(method, url.pathname)({ req, res, url });
    } catch (error) {
      sendError(res, error, this.#deps.logger);
    }
  }

  #passThrough(
    route: PassThroughRoute,
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
  ): void {
    this.#refuseWhileStopping();
    this.#passedThrough.add(res);
    res.once('close', () => this.#passedThrough.delete(res));
    route.forward(req, res, url, (error) => sendError(res, error, this.#deps.logger));
  }

  /** A request on a connection that was still busy when `stop()` began: too late to pass it on. */
  #refuseWhileStopping(): void {
    if (this.#server === null) throw new AppError('unavailable', 'The bridge is shutting down');
  }

  /**
   * A WebSocket handshake: only the services' `ws` paths take one (the Playwright server). Every
   * refusal is answered on the socket in the API's error format.
   */
  #upgrade(req: http.IncomingMessage, socket: Duplex, head: Buffer): void {
    try {
      this.#refuseWhileStopping();
      const url = parseUrl(req.url);
      const route = this.#deps.passThrough?.match(url.pathname);
      if (route?.scheme !== 'ws') {
        throw new AppError('not-found', `No WebSocket endpoint at ${url.pathname}`, {
          endpoint: `GET ${url.pathname}`,
        });
      }
      this.#checkAccess(req, accessFor('service'));
      this.#deps.logger.debug(`upgrade ${url.pathname} → ${route.name}`);
      route.upgrade(req, socket, head, url, (error) =>
        sendSocketError(socket, error, this.#deps.logger),
      );
    } catch (error) {
      sendSocketError(socket, error, this.#deps.logger);
    }
  }

  /**
   * Host and origin rules (docs/usage/security.md#host-and-origin). The services refuse a foreign
   * origin for every method: a page could open a WebSocket or read an event stream. The API and
   * the services refuse what a browser sends for another site's page; the web UI's pages only let
   * a navigation through, its data routes refuse it too.
   */
  #checkAccess(req: http.IncomingMessage, options: AccessOptions): void {
    checkAccess(
      req,
      { allowedHosts: this.#allowedHosts, ownHostnames: this.#deps.hostnames ?? [] },
      options,
    );
  }
}

/** `Upgrade` is a comma-separated list of protocols, compared case-insensitively. */
function isWebSocketUpgrade(req: http.IncomingMessage): boolean {
  const header = req.headers.upgrade ?? '';
  return header
    .split(',')
    .some((token) => token.trim().toLowerCase().split('/')[0] === 'websocket');
}

/** The request target as a URL. An absolute-form target such as `http://[` doesn't parse. */
function parseUrl(target: string | undefined): URL {
  try {
    return new URL(target ?? '/', 'http://bridge');
  } catch {
    throw new AppError('invalid', 'The request URL is not valid');
  }
}
