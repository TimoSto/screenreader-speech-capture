import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import {
  assertDistinctPorts,
  configFields,
  overriddenFields,
  startConfig,
  type CheckedConfigPatch,
  type ConfigField,
} from '../../domain/config/index.js';
import {
  ConfigError,
  type EnvironmentSettings,
  type LoadedConfig,
  type PrepareConfig,
  type UsableConfig,
} from '../ports/in/prepare-config.js';
import type { ConfigStore } from '../ports/out/config-store.js';
import type { HostCheck } from '../ports/out/host-check.js';
import { checked, readConfigFile, type ConfigFile } from '../support/read-config-file.js';
import { saveConfigPatch, warnPinned } from '../support/save-config.js';
import { fallBackFromUnusableHosts, type HostFix } from './host-fallback.js';

const show = (value: unknown) => JSON.stringify(value);

type Sources = ReadonlyMap<ConfigField, string>;

const sourceIn = (sources: Sources, field: ConfigField) =>
  sources.get(field) ?? 'a flag or environment variable';

/** The settings flags and variables set, checked. An error names what set the invalid one. */
function checkOverrides(overrides: unknown, sources: Sources): CheckedConfigPatch {
  return checked(overrides, (field) =>
    field?.includes('.') ? `Invalid ${sourceIn(sources, field as ConfigField)}` : 'Invalid setting',
  );
}

/** A warning for each setting of the file this bridge doesn't know. */
const unknownSettingWarnings = (file: ConfigFile, location: string): string[] =>
  file.names.map((name) => `${name}: unknown setting in ${location}, ignored`);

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

  /**
   * Defaults, then the config file, then flags and environment variables
   * (docs/usage/configuration.md).
   */
  async load(patch: unknown, sources: Sources = new Map()): Promise<LoadedConfig> {
    const sourceOf = (field: ConfigField) => sourceIn(sources, field);
    const read = await readConfigFile(this.#deps.store);
    const { file } = read;
    const overrides = checkOverrides(patch, sources);
    const config = startConfig(file, overrides);
    try {
      assertDistinctPorts(config);
    } catch (error) {
      throw new ConfigError(`Invalid setting: ${errorMessage(error)}`, { cause: error });
    }
    const warnings = [...read.warnings, ...unknownSettingWarnings(read, this.#deps.store.location)];
    for (const { field, file: saved, override } of overriddenFields(file, overrides)) {
      warnings.push(
        `${field}: the config file sets ${show(saved)}, but ${sourceOf(field)} sets ${show(override)}, which wins`,
      );
    }
    const pinned = new Map(
      [...configFields(overrides).keys()].map((field) => [field, sourceOf(field)]),
    );
    return { config, file, overrides, pinned, warnings };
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
