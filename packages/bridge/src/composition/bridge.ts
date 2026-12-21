import { errorDetail } from '@screenreader-speech-capture/shared/rules';
import { setMaxListeners } from 'node:events';
import { NodeEventLoop } from '../adapters/out/clock/node-event-loop.js';
import { SystemClock } from '../adapters/out/clock/system-clock.js';
import type { Bridge } from '../application/ports/in/run-bridge.js';
import { StartupError } from '../application/ports/out/listener.js';
import { PlaywrightService } from '../application/services/playwright-service.js';
import { ConfigService } from '../application/services/config-service.js';
import { LifecycleState } from '../domain/lifecycle-state.js';
import { buildHttp } from './http.js';
import { buildLifecycle } from './lifecycle.js';
import { buildNativeInput } from './native-input.js';
import type { BridgeOptions } from './options.js';
import { createPlaywrightSupervisor } from './playwright.js';
import { buildSpeech } from './speech.js';
import { loadStartupConfig } from './startup-config.js';
import { buildStatus } from './status.js';
import { createProcessResources, type ProcessResources } from './process-resources.js';
import { buildTcpCapture } from './tcp.js';

/** A busy port needs no stack: the message says what to do. Anything else is unexpected. */
function describeStartFailure(error: unknown): string {
  if (error instanceof StartupError) return error.message;
  return errorDetail(error);
}

/**
 * Starts the bridge. An invalid setting rejects with a `ConfigError` before anything starts.
 * Any other failure to start is written to the bridge log before the promise rejects, and so is
 * a failure to stop. `resources` are the console and the child processes it shares with the
 * process (default: its own, so two bridges in one process don't share them).
 */
export async function startBridge(
  options: BridgeOptions,
  resources: ProcessResources = createProcessResources(),
): Promise<Bridge> {
  const replacements = options.replacements ?? {};
  const runtime = options.runtime ?? {};
  const { config, loaded, store, hostCheck, log, bridgeLogger, configLogger } =
    await loadStartupConfig(options, resources.terminal);

  try {
    const clock = replacements.clock ?? new SystemClock();
    const eventLoop = new NodeEventLoop();
    const startedAt = clock.now();
    // Aborted when the shutdown begins (`BridgeLifecycleService`).
    const shutdown = new AbortController();
    // Every pending request listens to it, so no number of listeners is suspicious.
    setMaxListeners(0, shutdown.signal);

    const { events, speechLog, speech, waits, sessions } = buildSpeech({
      config,
      clock,
      eventLoop,
      startedAt,
      log,
      shutdown: shutdown.signal,
      onListenerError: (error) =>
        bridgeLogger.error(`event listener failed: ${errorDetail(error)}`),
    });
    const supervisor = createPlaywrightSupervisor(
      config,
      runtime,
      replacements,
      log,
      clock,
      resources.trees,
    );
    const configService = new ConfigService({
      store,
      logger: configLogger,
      loaded,
      active: config,
      hostCheck,
    });
    const playwright = new PlaywrightService({ supervisor, config });
    const { injector, windows, input, captures, focus, queue } = await buildNativeInput({
      replacements,
      log,
      clock,
      eventLoop,
      speechLog,
      events,
      processes: playwright,
      shutdown: shutdown.signal,
    });
    const { connectionState, tcpStartup } = buildTcpCapture({
      config,
      startupConfig: configService,
      configLocation: store.location,
      pinned: loaded.pinned,
      speech,
      clock,
      logs: { capture: log.for('speech-capture'), config: configLogger },
      replacements,
      runtime,
      flush: () => resources.terminal.flush(),
      cancelStart: options.cancelStart,
    });

    const state = new LifecycleState();
    const status = buildStatus({
      version: options.version,
      startedAt,
      activeConfig: () => configService.get(),
      state,
      speechLog,
      playwright: supervisor,
      connectionState,
      injector,
      windows,
    });
    const http = buildHttp({
      settings: config.http,
      ports: { speech, waits, status, config: configService, sessions, input, captures, focus },
      playwright,
      runtime,
      log,
    });
    const lifecycle = buildLifecycle({
      state,
      tcp: tcpStartup,
      http,
      playwright,
      inputQueue: queue,
      shutdown,
      status,
      config,
      clock,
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
