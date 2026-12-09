import { errorDetail } from '@screenreader-speech-capture/shared/rules';
import { setMaxListeners } from 'node:events';
import { SERVICE_ROUTES } from '../adapters/common/net/service-route.js';
import { bridgeApiUrl } from '../adapters/in/web-ui/ui-mount.js';
import { SystemClock } from '../adapters/out/clock/system-clock.js';
import { readySummary } from '../adapters/out/log/ready-summary.js';
import type { GetStatus } from '../application/ports/in/get-status.js';
import type { ManageSessions } from '../application/ports/in/manage-sessions.js';
import type { ManageSpeech } from '../application/ports/in/manage-speech.js';
import { StartupError } from '../application/ports/out/listener.js';
import type { Logger } from '../application/ports/out/logger.js';
import { BridgeLifecycleService } from '../application/services/bridge-lifecycle-service.js';
import { ChildServicesService } from '../application/services/child-services-service.js';
import { ConfigService } from '../application/services/config-service.js';
import { StatusService } from '../application/services/status-service.js';
import type { ConfigField } from '../domain/config/index.js';
import { LifecycleState } from '../domain/lifecycle-state.js';
import { openConfig } from './config-file.js';
import { buildHttp } from './http.js';
import { createLogging } from './logging.js';
import { buildNativeInput } from './native-input.js';
import type { Replacements, RuntimeOptions } from './options.js';
import { createSupervisors } from './services.js';
import { buildSpeech } from './speech.js';
import { buildTcpCapture } from './tcp.js';

export interface BridgeOptions {
  version: string;
  /** Settings from flags and environment variables. They win over the config file. */
  overrides?: unknown;
  /** What sets each override, for example `--tcp-port` or `SR_SPEECH_TCP_PORT`. */
  overrideSources?: ReadonlyMap<ConfigField, string>;
  /** The config file. Default: the default location. */
  configFile?: string;
  /** Aborted to give up a start that waits for an answer on the console (a shutdown signal). */
  cancelStart?: AbortSignal;
  /** Gets the `[bridge]` log as soon as there is one, for crashes while the bridge starts. */
  onLog?: (log: Logger) => void;
  /** Settings of the process, each with a default. */
  runtime?: RuntimeOptions;
  /** Adapters that replace the real ones. Production code leaves them out. */
  replacements?: Replacements;
}

export interface Bridge {
  readonly tcpPort: number;
  readonly httpPort: number;
  readonly speech: ManageSpeech;
  readonly sessions: ManageSessions;
  /** The status as `GET /api/v1/status` reports it; still readable after `stop()`. */
  readonly status: GetStatus;
  /** The `[bridge]` log, for lifecycle messages from outside (signals, crashes). */
  readonly log: Logger;
  /**
   * Stops the bridge (docs/usage/operations.md#shutdown). `reason`, for example the signal, goes
   * into the log. Calling it again returns the same shutdown.
   */
  stop(reason?: string): Promise<void>;
}

/** A busy port needs no stack: the message says what to do. Anything else is unexpected. */
function describeStartFailure(error: unknown): string {
  if (error instanceof StartupError) return error.message;
  return errorDetail(error);
}

/**
 * Starts the bridge. An invalid setting rejects with a `ConfigError` before anything starts.
 * Any other failure to start is written to the bridge log before the promise rejects, and so is
 * a failure to stop.
 */
export async function assembleBridge(options: BridgeOptions): Promise<Bridge> {
  const { version } = options;
  const replacements = options.replacements ?? {};
  const runtime = options.runtime ?? {};
  const { store, hostCheck, bootstrap } = openConfig(options.configFile, replacements.configStore);
  const loaded = await bootstrap.load(options.overrides, options.overrideSources);
  const { pinned, warnings } = loaded;

  const log = createLogging(loaded.config, {
    version,
    configLocation: store.location,
    sinks: replacements.sinks,
  });
  const bridgeLogger = log.for('bridge');
  const configLogger = log.for('config');
  options.onLog?.(bridgeLogger);
  for (const warning of warnings) configLogger.warn(warning);
  const usable = await bootstrap.useUsableHosts(loaded);
  for (const warning of usable.warnings) configLogger.warn(warning);
  const { config } = usable;

  try {
    const clock = replacements.clock ?? new SystemClock();
    const startedAt = clock.now();
    // Aborted when the shutdown begins (`BridgeLifecycleService`).
    const shutdown = new AbortController();
    // Every pending request listens to it, so no number of listeners is suspicious.
    setMaxListeners(0, shutdown.signal);

    const { events, speechLog, speech, waits, sessions } = buildSpeech({
      config,
      clock,
      startedAt,
      log,
      shutdown: shutdown.signal,
      onListenerError: (error) =>
        bridgeLogger.error(`event listener failed: ${errorDetail(error)}`),
    });
    const supervisors = createSupervisors(config, { ...runtime, ...replacements }, log, clock);
    const configService = new ConfigService({
      store,
      logger: configLogger,
      active: config,
      pinned,
      hostCheck,
    });
    const activeConfig = () => configService.get();
    const childServices = new ChildServicesService({ supervisors, config: activeConfig });
    const { injector, windows, input, captures, focus } = await buildNativeInput({
      replacements,
      log,
      clock,
      speechLog,
      events,
      processes: childServices,
      shutdown: shutdown.signal,
    });

    const { captureState, tcpStartup } = buildTcpCapture({
      config,
      startupConfig: configService,
      configLocation: store.location,
      pinned,
      speech,
      clock,
      logs: { capture: log.for('speech-capture'), config: configLogger },
      replacements,
      runtime,
      cancelStart: options.cancelStart,
    });
    const lifecycleState = new LifecycleState();
    const status = new StatusService({
      state: lifecycleState,
      capture: captureState,
      log: speechLog,
      supervisors,
      config: activeConfig,
      version,
      startedAt,
      injector,
      windows,
    });
    const { http, ui } = buildHttp({
      ports: {
        speech,
        waits,
        status,
        config: configService,
        sessions,
        input,
        captures,
        focus,
      },
      childServices,
      runtime,
      log,
    });

    const lifecycle = new BridgeLifecycleService({
      state: lifecycleState,
      tcp: tcpStartup,
      http: { start: () => http.start(config.http), stop: () => http.stop() },
      httpListening: async (port) => ui?.mount(bridgeApiUrl(config.http.host, port)),
      childServices,
      shutdown,
      readyMessage: (ports) =>
        readySummary({
          config: activeConfig(),
          routes: SERVICE_ROUTES,
          ports,
          services: status.status().services,
          webUi: ui !== undefined,
          nativeInput: injector.availability,
          tookMs: clock.now().getTime() - startedAt.getTime(),
        }),
      logger: bridgeLogger,
    });
    const ports = await lifecycle.start();

    return {
      tcpPort: ports.tcp,
      httpPort: ports.http,
      speech,
      sessions,
      status,
      log: bridgeLogger,
      stop: (reason) => lifecycle.stop(reason),
    };
  } catch (error) {
    bridgeLogger.error(describeStartFailure(error));
    throw error;
  }
}
