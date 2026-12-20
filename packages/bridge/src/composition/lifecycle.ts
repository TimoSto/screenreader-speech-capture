import { ReadySummary } from '../adapters/out/log/ready-summary.js';
import type { ChildServices } from '../application/contracts/child-services.js';
import type { TcpStartup } from '../application/contracts/tcp-startup.js';
import type { GetStatus } from '../application/ports/in/get-status.js';
import type { BridgeLifecycle } from '../application/ports/in/lifecycle.js';
import type { Clock } from '../application/ports/out/clock.js';
import type { HttpListener } from '../application/ports/out/listener.js';
import type { Logger } from '../application/ports/out/logger.js';
import { BridgeLifecycleService } from '../application/services/bridge-lifecycle-service.js';
import type { InputQueue } from '../application/support/input-queue.js';
import type { Config } from '../domain/config/index.js';
import type { LifecycleState } from '../domain/lifecycle-state.js';

interface LifecycleOptions {
  state: LifecycleState;
  tcp: TcpStartup;
  http: HttpListener;
  childServices: ChildServices;
  inputQueue: InputQueue;
  /** Aborted when the shutdown begins. */
  shutdown: AbortController;
  status: GetStatus;
  /** The settings the bridge started with. */
  config: Config;
  clock: Clock;
  /** `[bridge]` log. */
  logger: Logger;
}

/**
 * The last stage of the start: the lifecycle that starts and stops the TCP capture, the HTTP
 * server and the child services in order.
 */
export function buildLifecycle(options: LifecycleOptions): BridgeLifecycle {
  return new BridgeLifecycleService({ ...options, readyReport: new ReadySummary(options.logger) });
}
