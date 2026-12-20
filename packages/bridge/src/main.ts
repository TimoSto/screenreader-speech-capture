// In-process entry for the CLI and the tests, which delegates to the composition root in composition/
// (the only place that knows the concrete adapters, docs/implementation/architecture.md).
import { startBridge as composeBridge } from './composition/bridge.js';
import type { BridgeOptions } from './composition/options.js';
import { openConfig } from './composition/config-file.js';
import { createProcessResources } from './composition/process-resources.js';
import type { EnvironmentSettings } from './application/ports/in/prepare-config.js';
import type { Bridge } from './application/ports/in/run-bridge.js';

export { ConfigError } from './application/ports/in/prepare-config.js';
export type { Bridge } from './application/ports/in/run-bridge.js';
export type { BridgeOptions };

/**
 * The console and child processes of the bridge this process runs. Made here, not in the
 * composition root, because the CLI's forced exit and last flush need them before the bridge is
 * there and after it stopped. Bridges started through `startBridge` here share them; `composeBridge` without
 * `resources` gives a bridge its own.
 */
const resources = createProcessResources();

/** Starts the bridge in this process, on its console and child process registry. */
export function startBridge(options: BridgeOptions): Promise<Bridge> {
  return composeBridge(options, resources);
}

/**
 * For an exit that can't wait for `stop()`: ends the child services' process trees at once,
 * synchronously (docs/usage/operations.md#shutdown).
 */
export function killChildProcessesNow(): void {
  resources.killNow();
}

/** Writes out the console output that is still buffered, before the process exits. */
export function flushOutput(): Promise<void> {
  return resources.flush();
}

interface SaveConfigOptions {
  /** The settings to save, from flags. */
  settings: unknown;
  /** The settings environment variables hold: not saved, but the next start uses them too. */
  environment: EnvironmentSettings;
  /** The config file. Default: the default location. */
  configFile?: string;
  warn: (message: string) => void;
}

/** Saves settings to the config file without starting the bridge. Resolves with its location. */
export async function saveConfig(options: SaveConfigOptions): Promise<string> {
  const { store, bootstrap } = openConfig(options.configFile);
  await bootstrap.save(options.settings, options.environment, options.warn);
  return store.location;
}
