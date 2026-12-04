// Composition root, with the helpers in composition/: the only place that knows the concrete
// adapters (docs/implementation/architecture.md).
import { setMaxListeners } from 'node:events';
import { hostname } from 'node:os';
import { API_VERSION, firstSeqOfRun } from '@screenreader-speech-capture/shared';
import { flushConsole } from './adapters/in/cli/lifecycle.js';
import { HttpServer } from './adapters/in/http/http-server.js';
import { bridgeApiUrl, createUiMount } from './adapters/in/http/ui-mount.js';
import { TcpListener } from './adapters/in/tcp/tcp-listener.js';
import { ListenError } from './adapters/shared/net/listen.js';
import { SystemClock } from './adapters/out/clock/system-clock.js';
import { FsConfigStore } from './adapters/out/fs-config/fs-config-store.js';
import { flushTerminal } from './adapters/out/log/async-console.js';
import { InProcessEventBus } from './adapters/out/memory/in-process-event-bus.js';
import { defaultConfigFile } from './adapters/out/platform/paths.js';
import { killAllTreesNow } from './adapters/out/process/process-tree.js';
import type { ManageSessions } from './application/ports/in/manage-sessions.js';
import type { SpeechUseCases } from './application/ports/in/speech.js';
import type { Logger } from './application/ports/out/logger.js';
import { BridgeLifecycleService } from './application/services/bridge-lifecycle-service.js';
import { ChildServicesService } from './application/services/child-services-service.js';
import { ConfigService } from './application/services/config-service.js';
import { InputCaptureService } from './application/services/input-capture-service.js';
import { WindowFocusService } from './application/services/window-focus-service.js';
import { NativeInputService } from './application/services/native-input-service.js';
import { SessionService } from './application/services/session-service.js';
import { SpeechService } from './application/services/speech-service.js';
import type { BridgeState } from './application/ports/in/get-status.js';
import { StatusService } from './application/services/status-service.js';
import { SerialInputQueue } from './application/shared/input-queue.js';
import { TcpStartupService } from './application/services/tcp-startup-service.js';
import { TranscriptService } from './application/services/transcript-service.js';
import { WaitForSpeechService } from './application/services/wait-for-speech-service.js';
import { loadConfig } from './composition/load-config.js';
import { readySummary } from './composition/summary.js';
import { createInputInjector } from './composition/input.js';
import { createWindowSystem } from './composition/window-system.js';
import { createLogging } from './composition/logging.js';
import { createOperatorPrompt } from './composition/prompt.js';
import { yieldEvery } from './composition/pace.js';
import { tcpStartupHints } from './composition/tcp-startup-hints.js';
import { proxyRoutes } from './composition/proxies.js';
import { createSupervisors } from './composition/services.js';
import type { TestSeams } from './composition/test-seams.js';
import { CaptureState } from './domain/capture.js';
import { configFields, overriddenFields, type ConfigField } from './domain/config/index.js';
import { PortUnavailableError } from './application/ports/out/listener.js';
import { SpeechLog } from './domain/speech-log.js';

export { ConfigError } from './composition/load-config.js';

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
  /** Replacements for tests. Production code leaves it out. */
  testSeams?: TestSeams;
}

export interface Bridge {
  readonly tcpPort: number;
  readonly httpPort: number;
  readonly speech: SpeechUseCases;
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

/** The web UI shipped with the package: `ui/` next to the bundled `cli.mjs` (`dist/ui`). */
const SHIPPED_UI_DIR = new URL('./ui/', import.meta.url);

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

const show = (value: unknown) => JSON.stringify(value);

/** A busy port needs no stack: the message says what to do. Anything else is unexpected. */
function describeStartFailure(error: unknown): string {
  if (error instanceof ListenError || error instanceof PortUnavailableError) return error.message;
  return error instanceof Error ? (error.stack ?? String(error)) : String(error);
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
  const sourceOf = (field: ConfigField) =>
    options.overrideSources?.get(field) ?? 'a flag or environment variable';
  const {
    config,
    file: savedFile,
    overrides,
    unknown: unknownSettings,
    ignored,
    warnings,
  } = await loadConfig(store, options.overrides, sourceOf);

  const log = createLogging(config, {
    version,
    configLocation: store.location,
    sinks: seams.sinks,
  });
  const bridgeLogger = log.for('bridge');
  const configLogger = log.for('config');
  for (const warning of warnings) configLogger.warn(warning);
  for (const name of ignored) {
    configLogger.warn(`${name}: unknown setting in ${store.location}, ignored`);
  }
  for (const { field, file: saved, override } of overriddenFields(savedFile, overrides)) {
    configLogger.warn(
      `${field}: the config file sets ${show(saved)}, but ${sourceOf(field)} sets ${show(override)}, which wins`,
    );
  }

  try {
    const clock = seams.clock ?? new SystemClock();
    const startedAt = clock.now();
    const events = new InProcessEventBus((error) =>
      bridgeLogger.error(`event listener failed: ${String(error)}`),
    );
    // `seq` starts at the start time, so it keeps rising across restarts (docs/usage/http-api.md).
    const speechLog = new SpeechLog(
      config.buffer.maxEntries,
      firstSeqOfRun(startedAt.getTime()),
      (event) => events.publish(event),
    );

    new TranscriptService({
      events,
      transcript: log.for('speech-capture', { channel: 'speech' }),
    }).start();
    const speech = new SpeechService({ log: speechLog, events, clock });
    // Aborted when the shutdown begins (`BridgeLifecycleService`).
    const shutdown = new AbortController();
    // Every pending request listens to it, so no number of listeners is suspicious.
    setMaxListeners(0, shutdown.signal);
    const waits = new WaitForSpeechService({
      log: speechLog,
      events,
      clock,
      // A long buffer lets speech capture run in between (docs/usage/http-api.md, `/speech/wait`).
      pace: () => yieldEvery(256),
      shutdown: shutdown.signal,
    });
    const sessions = new SessionService({
      log: speechLog,
      clock,
      logger: log.for('bridge'),
    });
    const injector = seams.inputInjector ?? (await createInputInjector(log.for('native-input')));
    const windows = seams.windowSystem ?? (await createWindowSystem(log.for('native-input')));
    const supervisors = createSupervisors(config, seams, log);
    const inputQueue = new SerialInputQueue({
      shutdown: shutdown.signal,
      logger: log.for('native-input'),
    });
    const input = new NativeInputService({
      queue: inputQueue,
      injector,
      windows,
      services: supervisors,
      clock,
      logger: log.for('native-input'),
    });
    const captures = new InputCaptureService({
      input,
      log: speechLog,
      events,
      clock,
      pace: () => yieldEvery(256),
      shutdown: shutdown.signal,
    });
    const configService = new ConfigService({
      store,
      logger: configLogger,
      active: config,
      file: savedFile,
      unknownSettings,
      pinned: new Map([...configFields(overrides).keys()].map((field) => [field, sourceOf(field)])),
    });
    const focus = new WindowFocusService({
      windows,
      queue: inputQueue,
      services: supervisors,
      clock,
      logger: log.for('native-input'),
    });
    const childServices = new ChildServicesService({
      supervisors,
      config: () => configService.get(),
    });

    const captureState = new CaptureState(() => clock.now());
    const tcp = new TcpListener(speech, captureState, log.for('speech-capture'));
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
      hints: tcpStartupHints(
        store.location,
        configFields(overrides).has('tcp.port') ? sourceOf('tcp.port') : undefined,
      ),
      ...(prompt === null || prompt === undefined ? {} : { prompt }),
      configLocation: store.location,
      logger: configLogger,
    });
    const status = new StatusService({
      // The lifecycle is built below; the state is read per request.
      state: (): BridgeState => lifecycle.state(),
      capture: captureState,
      log: speechLog,
      supervisors,
      config: () => configService.get(),
      version,
      apiVersion: API_VERSION,
      startedAt,
      injector,
      windows,
    });
    const ui = createUiMount(seams.uiDir ?? SHIPPED_UI_DIR, log.for('web-ui'));
    const http = new HttpServer({
      speech,
      waits,
      status,
      config: configService,
      sessions,
      input,
      captures,
      focus,
      logger: log.for('http-api'),
      hostnames: [hostname()],
      proxies: proxyRoutes(childServices),
      ...(ui ? { ui: ui.handler } : {}),
      ...(seams.ssePingMs === undefined ? {} : { pingMs: seams.ssePingMs }),
    });

    const lifecycle = new BridgeLifecycleService({
      tcp: tcpStartup,
      http: { start: () => http.start(config.http), stop: () => http.stop() },
      httpListening: async (port) => ui?.mount(bridgeApiUrl(config.http.host, port)),
      services: childServices,
      shutdown,
      readyMessage: (ports) =>
        readySummary({
          config: configService.get(),
          ports,
          supervisors,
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
      capture: captureState,
      log: bridgeLogger,
      stop: (reason) => lifecycle.stop(reason),
    };
  } catch (error) {
    bridgeLogger.error(describeStartFailure(error));
    throw error;
  }
}
