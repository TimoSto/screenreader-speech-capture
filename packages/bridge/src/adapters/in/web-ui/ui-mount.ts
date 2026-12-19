import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import { existsSync } from 'node:fs';
import type http from 'node:http';
import {
  BRIDGE_API_URL_ENV,
  LOCAL_HEADER,
  PROTOCOL_HEADER,
  PROTOCOL_HEADER_ENV,
  UI_DATA_PATHS,
  UI_LOGGER_KEY,
} from '@screenreader-speech-capture/shared';
import type { Logger } from '../../../application/ports/out/logger.js';
import { AppError } from '../../../domain/errors.js';
import type { WebUiState } from '../../../domain/lifecycle-state.js';
import { hostPort, isOwnAddress, isWildcard } from '../../common/net/reachable-urls.js';
import type { UiHandler } from '../http/ui-handler.js';

/** The `adapter-node` handler of the SvelteKit app (`packages/ui`, copied to `dist/ui`). */
type NodeHandler = (req: http.IncomingMessage, res: http.ServerResponse, next: () => void) => void;

/**
 * The web UI inside the bridge process (docs/implementation/architecture.md#the-web-ui-a-sveltekit-bff),
 * a driving adapter of its own: the HTTP server hands it every path outside the API and the
 * services, and its BFF calls the API over loopback.
 * Requests wait until {@link mount} has loaded the SvelteKit server.
 */
export interface UiMount {
  readonly handler: UiHandler;
  /**
   * Points the BFF at the bridge's own HTTP API and loads the SvelteKit server. SvelteKit reads
   * its environment when it loads, so this comes after the port is known. Never rejects: a
   * failure is logged and resolves with `failed`, the API keeps working and the UI answers 503.
   */
  mount(apiUrl: string): Promise<Exclude<WebUiState, 'off'>>;
}

/**
 * The UI shipped in `dir` (`handler.js` of the `adapter-node` build). `undefined` when there is
 * none: the bridge runs from source, or the package was built without the UI.
 */
export function createUiMount(dir: URL, logger: Logger): UiMount | undefined {
  const file = new URL('handler.js', dir);
  if (!existsSync(file)) {
    logger.debug(`no web UI at ${file.pathname}`);
    return undefined;
  }
  let settle!: { resolve(handler: NodeHandler): void; reject(error: unknown): void };
  const loaded = new Promise<NodeHandler>((resolve, reject) => {
    settle = { resolve, reject };
  });
  // A rejection nobody awaits yet (no request so far) is not an unhandled one.
  loaded.catch(() => undefined);

  const ui: UiHandler = {
    isDataPath: (pathname) => {
      const path = decoded(pathname);
      return UI_DATA_PATHS.some((base) => path === base || path.startsWith(`${base}/`));
    },
    handle: async (req, res) => {
      // The app lives under /ui (its SvelteKit base path); the bare address leads there.
      if (new URL(req.url ?? '/', 'http://localhost').pathname === '/') {
        res.writeHead(302, { location: '/ui/' }).end();
        return;
      }
      let handler: NodeHandler;
      try {
        handler = await loaded;
      } catch {
        throw new AppError('unavailable', 'The web UI failed to start');
      }
      // The bridge only speaks plain HTTP. adapter-node assumes https unless told otherwise, which
      // makes SvelteKit's CSRF check reject every same-origin body-less DELETE/POST (403).
      req.headers[PROTOCOL_HEADER] = 'http';
      if (isOwnAddress(req.socket?.remoteAddress)) req.headers[LOCAL_HEADER] = '1';
      else delete req.headers[LOCAL_HEADER];
      handler(req, res, () => {
        res.statusCode = 404;
        res.end();
      });
    },
  };

  return {
    handler: ui,
    async mount(apiUrl) {
      try {
        process.env[BRIDGE_API_URL_ENV] = apiUrl;
        process.env[PROTOCOL_HEADER_ENV] = PROTOCOL_HEADER;
        (globalThis as Record<symbol, unknown>)[UI_LOGGER_KEY] = logger;
        const module = (await import(file.href)) as { handler?: unknown };
        if (typeof module.handler !== 'function') throw new Error('handler.js has no `handler`');
        settle.resolve(module.handler as NodeHandler);
        logger.debug(`web UI loaded from ${file.pathname}`);
        return 'running';
      } catch (error) {
        logger.error(`web UI failed to start: ${errorMessage(error)}`);
        settle.reject(error);
        return 'failed';
      }
    },
  };
}

/**
 * A path as SvelteKit routes it: `/ui/%61pi/status` reaches the status route. One that can't be
 * decoded stays as it is; SvelteKit answers it with no route.
 */
function decoded(pathname: string): string {
  try {
    return pathname.split('%25').map(decodeURI).join('%25');
  } catch {
    return pathname;
  }
}

/**
 * Where the BFF reaches the bridge's HTTP API: over loopback, whatever address it listens on.
 */
export function bridgeApiUrl(host: string, port: number): string {
  const loopback = host === '::' ? '::1' : isWildcard(host) ? '127.0.0.1' : host;
  return `http://${hostPort(loopback, port)}`;
}
