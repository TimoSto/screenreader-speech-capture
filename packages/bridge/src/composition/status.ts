import type { ProcessSupervisor } from '../application/contracts/process-supervisor.js';
import type { GetStatus } from '../application/ports/in/get-status.js';
import type { InputInjector } from '../application/ports/out/input-injector.js';
import type { WindowSystem } from '../application/ports/out/window-system.js';
import { StatusService } from '../application/services/status-service.js';
import type { ServiceName } from '../domain/child-service.js';
import type { Config } from '../domain/config/index.js';
import type { ConnectionState } from '../domain/connection-state.js';
import type { LifecycleState } from '../domain/lifecycle-state.js';
import type { SpeechLog } from '../domain/speech-log.js';

interface StatusOptions {
  version: string;
  startedAt: Date;
  /** The settings in use now. */
  activeConfig: () => Config;
  /** Shared with the lifecycle, which changes it. */
  state: LifecycleState;
  speechLog: SpeechLog;
  supervisors: Readonly<Record<ServiceName, ProcessSupervisor>>;
  connectionState: ConnectionState;
  injector: Pick<InputInjector, 'availability'>;
  windows: Pick<WindowSystem, 'availability'>;
}

/** The status (`GET /status`), from what the other stages of the start built. */
export function buildStatus(options: StatusOptions): GetStatus {
  return new StatusService({
    state: options.state,
    capture: options.connectionState,
    log: options.speechLog,
    supervisors: options.supervisors,
    config: options.activeConfig,
    version: options.version,
    startedAt: options.startedAt,
    injector: options.injector,
    windows: options.windows,
  });
}
