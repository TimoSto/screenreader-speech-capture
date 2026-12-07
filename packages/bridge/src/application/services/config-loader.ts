import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import {
  assertDistinctPorts,
  configFields,
  DEFAULT_CONFIG,
  mergeConfig,
  overriddenFields,
  type ConfigField,
} from '../../domain/config/index.js';
import { ConfigError } from '../../domain/errors.js';
import type { LoadedConfig } from '../ports/in/load-config.js';
import type { ConfigStore } from '../ports/out/config-store.js';
import { checked, readConfigFile } from '../support/read-config-file.js';

const show = (value: unknown) => JSON.stringify(value);

/**
 * The configuration of a start (docs/usage/configuration.md): defaults, then the config file, then
 * flags and environment variables. `sources` names what sets each of those (`--tcp-port`).
 * Rejects with a {@link ConfigError}.
 */
export async function loadConfig(
  store: ConfigStore,
  overridesPatch: unknown,
  sources: ReadonlyMap<ConfigField, string> = new Map(),
): Promise<LoadedConfig> {
  const sourceOf = (field: ConfigField) => sources.get(field) ?? 'a flag or environment variable';
  const { file, unknown, names, warnings } = await readConfigFile(store);
  const overrides = checked(overridesPatch, (field) =>
    field?.includes('.') ? `Invalid ${sourceOf(field as ConfigField)}` : 'Invalid setting',
  );
  const config = mergeConfig(mergeConfig(DEFAULT_CONFIG, file), overrides);
  try {
    assertDistinctPorts(config);
  } catch (error) {
    throw new ConfigError(`Invalid setting: ${errorMessage(error)}`, { cause: error });
  }
  for (const name of names) warnings.push(`${name}: unknown setting in ${store.location}, ignored`);
  for (const { field, file: saved, override } of overriddenFields(file, overrides)) {
    warnings.push(
      `${field}: the config file sets ${show(saved)}, but ${sourceOf(field)} sets ${show(override)}, which wins`,
    );
  }
  const pinned = new Map(
    [...configFields(overrides).keys()].map((field) => [field, sourceOf(field)]),
  );
  return { config, file, unknownSettings: unknown, pinned, warnings };
}
