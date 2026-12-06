// Composition root, with the helpers in composition/: the only place that knows the concrete
// adapters (docs/implementation/architecture.md).
import { setMaxListeners } from 'node:events';
import { API_VERSION } from '@screenreader-speech-capture/shared';
import { flushConsole } from './adapters/in/cli/lifecycle.js';
import { bridgeApiUrl } from './adapters/in/http/ui-mount.js';
import { TcpListener } from './adapters/in/tcp/tcp-listener.js';
import { ListenHostCheck } from './adapters/common/net/host-check.js';
import { ListenError } from './adapters/common/net/listen.js';
import { SystemClock } from './adapters/out/clock/system-clock.js';
import { FsConfigStore } from './adapters/out/fs-config/fs-config-store.js';
import { flushTerminal } from './adapters/out/log/async-console.js';
import { defaultConfigFile } from './adapters/out/platform/paths.js';
import { killAllTreesNow } from './adapters/out/process/process-tree.js';
import type { ManageSessions } from './application/ports/in/manage-sessions.js';
import type { ManageSpeech } from './application/ports/in/manage-speech.js';
import type { Logger } from './application/ports/out/logger.js';
import { BridgeLifecycleService } from './application/services/bridge-lifecycle-service.js';
import { ChildServicesService } from './application/services/child-services-service.js';
import { loadConfig } from './application/services/config-loader.js';
import { fallBackFromUnusableHosts } from './application/services/host-fallback.js';
import { saveSettings } from './application/services/save-settings.js';
import { ConfigService } from './application/services/config-service.js';
import { StatusService } from './application/services/status-service.js';
import { TcpStartupService } from './application/services/tcp-startup-service.js';
import { buildHttp } from './composition/http.js';
import { buildNativeInput } from './composition/native-input.js';
import { buildSpeech } from './composition/speech.js';
import { readySummary } from './composition/summary.js';
import { createLogging } from './composition/logging.js';
import { createOperatorPrompt } from './composition/prompt.js';
import { tcpStartupHints } from './composition/tcp-startup-hints.js';
import { createSupervisors } from './composition/services.js';
import type { TestSeams } from './composition/test-seams.js';
import { CaptureState } from './domain/capture-state.js';
import type { ConfigField } from './domain/config/index.js';
import { PortUnavailableError } from './application/ports/out/listener.js';
import { errorDetail } from './domain/errors.js';

export { ConfigError } from './application/ports/in/load-config.js';
export { AppError } from './domain/errors.js';

interface BridgeOptions {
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
  /** Replacements for tests. Production code leaves it out. */
  testSeams?: TestSeams;
}

export interface Bridge {
  readonly tcpPort: number;
  readonly httpPort: number;
  readonly speech: ManageSpeech;
  readonly sessions: ManageSessions;
  readonly capture: Pick<CaptureState, 'captureStatus'>;
  /** The `[bridge]` log, for lifecycle messages from outside (signals, crashes). */
  readonly log: Logger;
  /**
   * Stops the bridge (docs/usage/operations.md#shutdown). `reason`, for example the signal, goes
   * into the log. Calling it again returns the same shutdown.
   */
  stop(reason?: string): Promise<void>;
}

/**
 * For an exit that can't wait for `stop()`: ends the child services' process trees at once,
 * synchronously (docs/usage/operations.md#shutdown).
 */
export function killChildProcessesNow(): void {
  killAllTreesNow();
}

/** Writes out the console output that is still buffered, before the process exits. */
export async function flushOutput(): Promise<void> {
  await flushTerminal();
  await flushConsole();
}

interface SaveConfigOptions {
  /** The settings to save, from flags. */
  settings: unknown;
  /** What sets each setting an environment variable holds. */
  envSources: ReadonlyMap<ConfigField, string>;
  /** The config file. Default: the default location. */
  configFile?: string;
  warn: (message: string) => void;
}

/** Saves settings to the config file without starting the bridge. Resolves with its location. */
export async function saveConfig(options: SaveConfigOptions): Promise<string> {
  const store = new FsConfigStore(options.configFile ?? defaultConfigFile());
  const quiet = () => undefined;
  await saveSettings(options.settings, {
    store,
    pinned: options.envSources,
    hostCheck: new ListenHostCheck(),
    logger: { error: options.warn, warn: options.warn, info: quiet, debug: quiet },
  });
  return store.location;
}

/** A busy port needs no stack: the message says what to do. Anything else is unexpected. */
function describeStartFailure(error: unknown): string {
  if (error instanceof ListenError || error instanceof PortUnavailableError) return error.message;
  return errorDetail(error);
}

/**
 * Starts the bridge. An invalid setting rejects with a `ConfigError` before anything starts.
 * Any other failure to start is written to the bridge log before the promise rejects, and so is
 * a failure to stop.
 */
export async function startBridge(options: BridgeOptions): Promise<Bridge> {
  const { version } = options;
  const seams = options.testSeams ?? {};
  const store = seams.configStore ?? new FsConfigStore(options.configFile ?? defaultConfigFile());
  const loaded = await loadConfig(store, options.overrides, options.overrideSources);
  const { pinned, warnings } = loaded;

  const log = createLogging(loaded.config, {
    version,
    configLocation: store.location,
    sinks: seams.sinks,
  });
  const bridgeLogger = log.for('bridge');
  const configLogger = log.for('config');
  options.onLog?.(bridgeLogger);
  for (const warning of warnings) configLogger.warn(warning);
  const config = await fallBackFromUnusableHosts(loaded.config, loaded.file, pinned, {
    hostCheck: new ListenHostCheck(),
    logger: configLogger,
  });

  try {
    const clock = seams.clock ?? new SystemClock();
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
    const supervisors = createSupervisors(config, seams, log, clock);
    const { injector, windows, input, captures, focus } = await buildNativeInput({
      seams,
      log,
      clock,
      speechLog,
      events,
      supervisors,
      shutdown: shutdown.signal,
    });
    const configService = new ConfigService({
      store,
      logger: configLogger,
      active: config,
      pinned,
      hostCheck: new ListenHostCheck(),
    });
    const activeConfig = () => configService.get();
    const childServices = new ChildServicesService({ supervisors, config: activeConfig });

    const captureState = new CaptureState(() => clock.now());
    const tcp = new TcpListener(speech, captureState, log.for('speech-capture'), clock);
    const prompt =
      seams.prompt === undefined
        ? createOperatorPrompt((message) => configLogger.warn(message), options.cancelStart)
        : seams.prompt;
    const tcpStartup = new TcpStartupService({
      listener: {
        start: (port) => tcp.start({ ...config.tcp, port }),
        stop: () => tcp.stop(),
      },
      config: configService,
      hints: tcpStartupHints(store.location, pinned.get('tcp.port')),
      ...(prompt === null || prompt === undefined ? {} : { prompt }),
      configLocation: store.location,
      logger: configLogger,
    });
    // The status reports the lifecycle's state, and the lifecycle's ready summary reads the
    // status: bound once the lifecycle is built below, `starting` until then.
    const bound: { lifecycle?: BridgeLifecycleService } = {};
    const status = new StatusService({
      state: () => bound.lifecycle?.state() ?? 'starting',
      capture: captureState,
      log: speechLog,
      supervisors,
      config: activeConfig,
      version,
      apiVersion: API_VERSION,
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
      seams,
      log,
    });

    const lifecycle = new BridgeLifecycleService({
      tcp: tcpStartup,
      http: { start: () => http.start(config.http), stop: () => http.stop() },
      httpListening: async (port) => ui?.mount(bridgeApiUrl(config.http.host, port)),
      childServices,
      shutdown,
      readyMessage: (ports) =>
        readySummary({
          config: activeConfig(),
          ports,
          services: status.status().services,
          webUi: ui !== undefined,
          nativeInput: injector.availability,
          tookMs: clock.now().getTime() - startedAt.getTime(),
        }),
      logger: bridgeLogger,
    });
    bound.lifecycle = lifecycle;
    const ports = await lifecycle.start();

    return {
      tcpPort: ports.tcp,
      httpPort: ports.http,
      speech,
      sessions,
      capture: captureState,
      log: bridgeLogger,
      stop: (reason) => lifecycle.stop(reason),
    };
  } catch (error) {
    bridgeLogger.error(describeStartFailure(error));
    throw error;
  }
}
