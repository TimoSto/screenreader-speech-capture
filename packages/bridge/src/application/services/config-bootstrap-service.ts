import { configFields, type ConfigField } from '../../domain/config/index.js';
import type { LoadedConfig } from '../ports/in/load-config.js';
import type { PrepareConfig, UsableConfig } from '../ports/in/prepare-config.js';
import type { ConfigStore } from '../ports/out/config-store.js';
import type { HostCheck } from '../ports/out/host-check.js';
import { loadConfig } from './config-loader.js';
import { overriddenWarning, saveConfigPatch } from '../support/save-config.js';
import { fallBackFromUnusableHosts } from './host-fallback.js';

interface ConfigBootstrapDeps {
  store: ConfigStore;
  hostCheck: HostCheck;
}

/** The configuration before the bridge runs (docs/usage/configuration.md). */
export class ConfigBootstrapService implements PrepareConfig {
  readonly #deps: ConfigBootstrapDeps;

  constructor(deps: ConfigBootstrapDeps) {
    this.#deps = deps;
  }

  load(overrides: unknown, sources?: ReadonlyMap<ConfigField, string>): Promise<LoadedConfig> {
    return loadConfig(this.#deps.store, overrides, sources);
  }

  useUsableHosts(loaded: LoadedConfig): Promise<UsableConfig> {
    return fallBackFromUnusableHosts(
      loaded.config,
      loaded.file,
      loaded.pinned,
      this.#deps.hostCheck,
    );
  }

  async save(
    patch: unknown,
    pinned: ReadonlyMap<ConfigField, string>,
    onWarning: (message: string) => void,
  ): Promise<void> {
    const { store, hostCheck } = this.#deps;
    const { config, warnings } = await loadConfig(store, undefined);
    for (const warning of warnings) onWarning(warning);
    const { changes } = await saveConfigPatch(
      { store, logger: { warn: onWarning }, active: config, pinned, hostCheck },
      patch,
    );
    // A setting a flag or variable pins keeps that value on the next start.
    for (const field of configFields(changes).keys()) {
      const source = pinned.get(field);
      if (source !== undefined) onWarning(overriddenWarning(field, source, store.location));
    }
  }
}
