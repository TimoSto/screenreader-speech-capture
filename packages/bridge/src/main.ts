// Entry of the package: the public API, which delegates to the composition root in composition/
// (the only place that knows the concrete adapters, docs/implementation/architecture.md).
import { flushConsole, flushTerminal } from './adapters/out/log/async-console.js';
import { killAllTreesNow } from './adapters/out/process/process-tree.js';
import type { ConfigField } from './domain/config/index.js';
import { assembleBridge, type Bridge, type BridgeOptions } from './composition/bridge.js';
import { openConfig } from './composition/config-file.js';

export { ConfigError } from './application/ports/in/prepare-config.js';
export type { Bridge, BridgeOptions };

/** Starts the bridge (see `assembleBridge`). */
export function startBridge(options: BridgeOptions): Promise<Bridge> {
  return assembleBridge(options);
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
  const { store, bootstrap } = openConfig(options.configFile);
  await bootstrap.save(options.settings, options.envSources, options.warn);
  return store.location;
}
