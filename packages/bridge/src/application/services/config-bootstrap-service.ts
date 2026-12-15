import { configFields, type ConfigField } from '../../domain/config/index.js';
import type { LoadedConfig } from '../ports/in/load-config.js';
import type {
  EnvironmentSettings,
  PrepareConfig,
  UsableConfig,
} from '../ports/in/prepare-config.js';
import type { ConfigStore } from '../ports/out/config-store.js';
import type { HostCheck } from '../ports/out/host-check.js';
import { checkOverrides, loadConfig, unknownSettingWarnings } from './config-loader.js';
import { readConfigFile } from '../support/read-config-file.js';
import { saveConfigPatch, warnPinned } from '../support/save-config.js';
import { fallBackFromUnusableHosts, type HostFix } from './host-fallback.js';

interface ConfigBootstrapDeps {
  store: ConfigStore;
  hostCheck: HostCheck;
  howToFixHost: HostFix;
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
      this.#deps.howToFixHost,
    );
  }

  async save(
    patch: unknown,
    environment: EnvironmentSettings,
    onWarning: (message: string) => void,
  ): Promise<void> {
    const { store, hostCheck } = this.#deps;
    const file = await readConfigFile(store);
    for (const warning of file.warnings) onWarning(warning);
    for (const warning of unknownSettingWarnings(file, store.location)) onWarning(warning);
    const overrides = checkOverrides(environment.settings, environment.sources);
    const { changes } = await saveConfigPatch(
      { store, onWarning, hostCheck },
      file,
      overrides,
      patch,
    );
    warnPinned(configFields(changes), environment.sources, store.location, onWarning);
  }
}
