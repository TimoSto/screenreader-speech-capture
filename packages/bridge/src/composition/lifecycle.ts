import { SERVICE_ROUTES } from '../adapters/common/net/service-route.js';
import type { BridgeLog } from '../adapters/out/log/bridge-log.js';
import { ReadySummary } from '../adapters/out/log/ready-summary.js';
import type { ProcessSupervisor } from '../application/contracts/process-supervisor.js';
import type { GetStatus } from '../application/ports/in/get-status.js';
import type { BridgeLifecycle } from '../application/ports/in/lifecycle.js';
import type { Clock } from '../application/ports/out/clock.js';
import type { Logger } from '../application/ports/out/logger.js';
import { BridgeLifecycleService } from '../application/services/bridge-lifecycle-service.js';
import type { ChildServicesService } from '../application/services/child-services-service.js';
import { StatusService } from '../application/services/status-service.js';
import type { Config } from '../domain/config/index.js';
import type { ServiceName } from '../domain/child-service.js';
import { LifecycleState } from '../domain/lifecycle-state.js';
import type { SpeechLog } from '../domain/speech-log.js';
import type { HttpApiPorts } from '../adapters/in/http/http-server.js';
import type { CaptureState } from '../domain/capture-state.js';
import type { TcpStartup } from '../application/contracts/tcp-startup.js';
import type { InputInjector } from '../application/ports/out/input-injector.js';
import type { WindowSystem } from '../application/ports/out/window-system.js';
import { buildHttp } from './http.js';
import type { RuntimeOptions } from './options.js';

interface LifecycleOptions {
  version: string;
  /** The settings the bridge started with (the HTTP server's). */
  config: Config;
  /** The settings in use now. */
  activeConfig: () => Config;
  clock: Clock;
  startedAt: Date;
  log: BridgeLog;
  /** `[bridge]` log. */
  logger: Logger;
  runtime: Pick<RuntimeOptions, 'uiDir' | 'ssePingMs'>;
  /** Aborted when the shutdown begins. */
  shutdown: AbortController;
  speechLog: SpeechLog;
  supervisors: Readonly<Record<ServiceName, ProcessSupervisor>>;
  childServices: ChildServicesService;
  captureState: CaptureState;
  tcpStartup: TcpStartup;
  injector: Pick<InputInjector, 'availability'>;
  windows: Pick<WindowSystem, 'availability'>;
  /** The use cases the HTTP API calls, but the status, which is built here. */
  api: Omit<HttpApiPorts, 'status'>;
}

/**
 * The last stage of the start: the status, the HTTP server and the lifecycle that starts and
 * stops the TCP capture, the HTTP server and the child services in order.
 */
export function buildLifecycle(options: LifecycleOptions): {
  status: GetStatus;
  lifecycle: BridgeLifecycle;
} {
  const { config } = options;
  const state = new LifecycleState();
  const status = new StatusService({
    state,
    capture: options.captureState,
    log: options.speechLog,
    supervisors: options.supervisors,
    config: options.activeConfig,
    version: options.version,
    startedAt: options.startedAt,
    injector: options.injector,
    windows: options.windows,
  });
  const { http, webUi } = buildHttp({
    settings: config.http,
    ports: { ...options.api, status },
    childServices: options.childServices,
    runtime: options.runtime,
    log: options.log,
  });
  const lifecycle = new BridgeLifecycleService({
    state,
    tcp: options.tcpStartup,
    http,
    childServices: options.childServices,
    shutdown: options.shutdown,
    readyReport: new ReadySummary(options.logger, () => ({
      config: options.activeConfig(),
      routes: SERVICE_ROUTES,
      webUi,
    })),
    status,
    clock: options.clock,
    logger: options.logger,
  });
  return { status, lifecycle };
}
