import { SERVICE_NAMES, type ServiceName, type ServiceStatus } from '../../domain/child-service.js';
import type { LifecycleState } from '../../domain/lifecycle-state.js';
import type { CaptureState } from '../../domain/capture-state.js';
import type { Config } from '../../domain/config/index.js';
import type { SpeechLog } from '../../domain/speech-log.js';
import type { GetStatus, Status } from '../ports/in/get-status.js';
import type { InputInjector } from '../ports/out/input-injector.js';
import type { ProcessSupervisor } from '../contracts/process-supervisor.js';
import type { WindowSystem } from '../ports/out/window-system.js';

interface StatusServiceDeps {
  /** The bridge's state (moved on by `BridgeLifecycleService`). */
  state: Pick<LifecycleState, 'current'>;
  capture: Pick<CaptureState, 'captureStatus'>;
  log: Pick<SpeechLog, 'stats' | 'sessions' | 'currentSession' | 'lastSpeechAt'>;
  supervisors: Readonly<Record<ServiceName, Pick<ProcessSupervisor, 'status'>>>;
  /** The active configuration, read at each use. */
  config: () => Config;
  /** Package version of the bridge. */
  version: string;
  /** `<major>.<minor>` of the HTTP API. */
  apiVersion: string;
  /** When this bridge run started. */
  startedAt: Date;
  /** Native input (keys, clicks). */
  injector: Pick<InputInjector, 'availability'>;
  /** Bringing windows to the front. */
  windows: Pick<WindowSystem, 'availability'>;
}

/** `GET /api/v1/status`. */
export class StatusService implements GetStatus {
  readonly #deps: StatusServiceDeps;

  constructor(deps: StatusServiceDeps) {
    this.#deps = deps;
  }

  status(): Status {
    const {
      state,
      capture,
      log,
      supervisors,
      config,
      version,
      apiVersion,
      startedAt,
      injector,
      windows,
    } = this.#deps;
    const { listener, connections } = capture.captureStatus();
    const { tcp } = config();
    const listed = log.sessions();
    const currentId = log.currentSession()?.id;
    return {
      bridge: {
        version,
        apiVersion,
        state: state.current(),
        startedAt,
      },
      tcp: {
        listening: listener?.listening ?? false,
        host: listener?.host ?? tcp.host,
        port: listener?.port ?? tcp.port,
        encoding: listener?.encoding ?? tcp.encoding,
        connections,
        lastSpeechAt: log.lastSpeechAt,
      },
      buffer: log.stats(),
      services: Object.fromEntries(
        SERVICE_NAMES.map((name) => [name, supervisors[name].status()]),
      ) as Record<ServiceName, ServiceStatus>,
      session: {
        current: listed.find((session) => session.id === currentId) ?? null,
        count: listed.length,
      },
      input: { native: injector.availability, focus: windows.availability },
    };
  }
}
