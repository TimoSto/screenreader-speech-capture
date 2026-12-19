import type { BridgeLog } from '../adapters/out/log/bridge-log.js';
import type { ConfigStore } from '../application/ports/out/config-store.js';
import type { Logger } from '../application/ports/out/logger.js';
import type { Config } from '../domain/config/index.js';
import type { LoadedConfig } from '../application/ports/in/prepare-config.js';
import type { BridgeOptions } from './options.js';
import { openConfig } from './config-file.js';
import type { Terminal } from '../adapters/out/log/async-console.js';
import { createLogging } from './logging.js';
import type { ListenHostCheck } from '../adapters/out/net/listen-host-check.js';

/** The settings the bridge starts with, and the log and config file they came with. */
export interface LoadedStartup {
  /** The configuration to use: the loaded one, without a saved host this machine can't bind. */
  config: Config;
  /** What was loaded, with what came from flags and environment variables. */
  loaded: LoadedConfig;
  store: ConfigStore;
  hostCheck: ListenHostCheck;
  log: BridgeLog;
  bridgeLogger: Logger;
  configLogger: Logger;
}

/**
 * Loads and checks the settings (an invalid one rejects with a `ConfigError`), opens the log, and
 * writes the warnings the load produced. Nothing is listening yet.
 */
export async function loadStartupConfig(
  options: BridgeOptions,
  terminal: Terminal,
): Promise<LoadedStartup> {
  const { store, hostCheck, bootstrap } = openConfig(
    options.configFile,
    options.replacements?.configStore,
  );
  const loaded = await bootstrap.load(options.overrides, options.overrideSources);
  const log = createLogging(loaded.config, {
    version: options.version,
    configLocation: store.location,
    sinks: options.replacements?.sinks,
    terminal,
  });
  const bridgeLogger = log.for('bridge');
  const configLogger = log.for('config');
  options.onLog?.(bridgeLogger);
  for (const warning of loaded.warnings) configLogger.warn(warning);
  const usable = await bootstrap.useUsableHosts(loaded);
  for (const warning of usable.warnings) configLogger.warn(warning);
  return {
    config: usable.config,
    loaded,
    store,
    hostCheck,
    log,
    bridgeLogger,
    configLogger,
  };
}
