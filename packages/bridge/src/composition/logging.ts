import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import { BridgeLog, type LogSink } from '../adapters/out/log/bridge-log.js';
import { createTerminal, type Terminal } from '../adapters/out/log/async-console.js';
import { consoleSink } from '../adapters/out/log/console-sink.js';
import { fileSink } from '../adapters/out/log/file-sink.js';
import { startupBanner } from '../adapters/out/log/startup-banner.js';
import { defaultLogFile } from '../adapters/out/platform/paths.js';
import type { Config } from '../domain/config/index.js';

function defaultSinks(config: Config, terminal: Terminal): { sinks: LogSink[]; file: string } {
  const file = config.log.file ?? defaultLogFile();
  return {
    sinks: [
      consoleSink({ speech: config.log.consoleSpeech, write: terminal.writer() }),
      fileSink(file),
    ],
    file,
  };
}

/**
 * The bridge log on the console and `config.log.file`, or on `sinks` (tests). Writes the
 * startup line.
 */
export function createLogging(
  config: Config,
  options: {
    version: string;
    configLocation: string;
    sinks?: LogSink[] | undefined;
    /** The console of this bridge. Default: its own. */
    terminal?: Terminal | undefined;
  },
): BridgeLog {
  const terminal = options.sinks === undefined ? (options.terminal ?? createTerminal()) : undefined;
  const { sinks, file } =
    terminal === undefined
      ? { sinks: options.sinks ?? [], file: null }
      : defaultSinks(config, terminal);
  const log = new BridgeLog(config.log.level, sinks);
  // Always written, so the console shows which version, config, log level and log file are in use.
  log.always(
    'bridge',
    startupBanner({
      config,
      version: options.version,
      configFile: options.configLocation,
      logFile: file,
    }),
  );
  // The console takes nothing more by then, so this reaches the file only.
  terminal?.onClosed((error) =>
    log
      .for('bridge')
      .warn(`console output closed (${errorMessage(error)}), logging to the file only`),
  );
  return log;
}
