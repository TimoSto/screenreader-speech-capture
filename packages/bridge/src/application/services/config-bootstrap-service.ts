import type { Config, ConfigField } from '../../domain/config/index.js';
import type { LoadedConfig } from '../ports/in/load-config.js';
import type { PrepareConfig } from '../ports/in/prepare-config.js';
import type { ConfigStore } from '../ports/out/config-store.js';
import type { HostCheck } from '../ports/out/host-check.js';
import type { Logger } from '../ports/out/logger.js';
import { loadConfig } from './config-loader.js';
import { ConfigService } from './config-service.js';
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

  useUsableHosts(loaded: LoadedConfig, logger: Logger): Promise<Config> {
    return fallBackFromUnusableHosts(loaded.config, loaded.file, loaded.pinned, {
      hostCheck: this.#deps.hostCheck,
      logger,
    });
  }

  async save(
    patch: unknown,
    pinned: ReadonlyMap<ConfigField, string>,
    logger: Logger,
  ): Promise<void> {
    const { store, hostCheck } = this.#deps;
    const { config, warnings } = await loadConfig(store, undefined);
    for (const warning of warnings) logger.warn(warning);
    await new ConfigService({ store, logger, active: config, pinned, hostCheck }).update(patch);
  }
}
