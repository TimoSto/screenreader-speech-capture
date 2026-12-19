import { TcpListener } from '../adapters/in/tcp/tcp-listener.js';
import { createTerminalPrompt } from '../adapters/out/terminal/terminal-prompt.js';
import type { StartupConfig } from '../application/contracts/startup-config.js';
import type { TcpStartup } from '../application/contracts/tcp-startup.js';
import type { RecordSpeech } from '../application/ports/in/record-speech.js';
import type { Clock } from '../application/ports/out/clock.js';
import type { Logger } from '../application/ports/out/logger.js';
import { TcpStartupService } from '../application/services/tcp-startup-service.js';
import { ConnectionState } from '../domain/connection-state.js';
import type { Config, ConfigField } from '../domain/config/index.js';
import { tcpStartupHints } from './startup-hints.js';
import type { Replacements, RuntimeOptions } from './options.js';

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
  replacements: Pick<Replacements, 'prompt'>;
  runtime: Pick<RuntimeOptions, 'interactive'>;
  /** Waits until the console has written what the log sent it, before a question. */
  flush: () => Promise<void>;
  /** Aborted to give up a pending question on the console. */
  cancelStart: AbortSignal | undefined;
}

/**
 * Speech capture on the TCP port: the listener, what it reports for the status, and its startup
 * that asks for another port when the configured one can't be used.
 */
export function buildTcpCapture(options: TcpCaptureOptions): {
  connectionState: ConnectionState;
  tcpStartup: TcpStartup;
} {
  const { config, clock, logs, replacements, runtime } = options;
  const connectionState = new ConnectionState(() => clock.now());
  const tcp = new TcpListener(options.speech, connectionState, logs.capture, clock);
  const prompt =
    replacements.prompt ??
    (runtime.interactive === false
      ? undefined
      : createTerminalPrompt({
          warn: (message) => logs.config.warn(message),
          flush: options.flush,
          ...(options.cancelStart === undefined ? {} : { signal: options.cancelStart }),
        }));
  const tcpStartup = new TcpStartupService({
    listener: {
      start: (port) => tcp.start({ ...config.tcp, port }),
      stop: () => tcp.stop(),
    },
    config: options.startupConfig,
    hints: tcpStartupHints(options.configLocation, options.pinned.get('tcp.port')),
    ...(prompt === undefined ? {} : { prompt }),
    configLocation: options.configLocation,
    logger: logs.config,
  });
  return { connectionState, tcpStartup };
}
