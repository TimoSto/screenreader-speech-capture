import { PLAYWRIGHT_PATH } from '@screenreader-speech-capture/shared';
import type { ServiceName } from '../../../domain/child-service.js';

/**
 * Where a child service is reached on the bridge's HTTP port, with a WebSocket: the proxy serves it there, and the
 * ready summary names it.
 */
export interface ServiceRoute {
  /** The path on the bridge, for example `/playwright`. Matched exactly; the query is kept. */
  readonly path: string;
}

/**
 * Each child service's route on the bridge's HTTP port (docs/usage/playwright-server.md). Here, not in
 * the proxy, because a driven adapter (the ready summary) names them too.
 */
export const SERVICE_ROUTES: Readonly<Record<ServiceName, ServiceRoute>> = {
  playwright: { path: PLAYWRIGHT_PATH },
};
