import { TcpListener } from '../adapters/in/tcp/tcp-listener.js';
import type { StartupConfig } from '../application/contracts/startup-config.js';
import type { TcpStartup } from '../application/contracts/tcp-startup.js';
import type { RecordSpeech } from '../application/ports/in/record-speech.js';
import type { Clock } from '../application/ports/out/clock.js';
import type { Logger } from '../application/ports/out/logger.js';
import { TcpStartupService } from '../application/services/tcp-startup-service.js';
import { CaptureState } from '../domain/capture-state.js';
import type { Config, ConfigField } from '../domain/config/index.js';
import { createOperatorPrompt } from './prompt.js';
import { tcpStartupHints } from './tcp-startup-hints.js';
import type { TestSeams } from './test-seams.js';

interface TcpCaptureOptions {
  config: Config;
  /** Takes the port the person at the console chooses. */
  startupConfig: StartupConfig;
  /** The config file, named in the hints. */
  configLocation: string;
  /** Settings a flag or an environment variable sets, with what sets each. */
  pinned: ReadonlyMap<ConfigField, string>;
  speech: RecordSpeech;
  clock: Clock;
  logs: {
    /** `[speech-capture]` log of the listener. */
    capture: Logger;
    /** `[config]` log of the startup, where the prompt warns too. */
    config: Logger;
  };
  seams: Pick<TestSeams, 'prompt'>;
  /** Aborted to give up a pending question on the console. */
  cancelStart: AbortSignal | undefined;
}

/**
 * Speech capture on the TCP port: the listener, what it reports for the status, and its startup
 * that asks for another port when the configured one can't be used.
 */
export function buildTcpCapture(options: TcpCaptureOptions): {
  captureState: CaptureState;
  tcpStartup: TcpStartup;
} {
  const { config, clock, logs, seams } = options;
  const captureState = new CaptureState(() => clock.now());
  const tcp = new TcpListener(options.speech, captureState, logs.capture, clock);
  const prompt =
    seams.prompt === undefined
      ? createOperatorPrompt((message) => logs.config.warn(message), options.cancelStart)
      : seams.prompt;
  const tcpStartup = new TcpStartupService({
    listener: {
      start: (port) => tcp.start({ ...config.tcp, port }),
      stop: () => tcp.stop(),
    },
    config: options.startupConfig,
    hints: tcpStartupHints(options.configLocation, options.pinned.get('tcp.port')),
    ...(prompt === null || prompt === undefined ? {} : { prompt }),
    configLocation: options.configLocation,
    logger: logs.config,
  });
  return { captureState, tcpStartup };
}
