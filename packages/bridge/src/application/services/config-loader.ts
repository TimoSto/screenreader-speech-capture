import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import {
  assertDistinctPorts,
  configFields,
  overriddenFields,
  startConfig,
  type CheckedConfigPatch,
  type ConfigField,
} from '../../domain/config/index.js';
import { ConfigError } from '../ports/in/prepare-config.js';
import type { LoadedConfig } from '../ports/in/load-config.js';
import type { ConfigStore } from '../ports/out/config-store.js';
import { checked, readConfigFile, type ConfigFile } from '../support/read-config-file.js';

const show = (value: unknown) => JSON.stringify(value);

type Sources = ReadonlyMap<ConfigField, string>;

const sourceIn = (sources: Sources, field: ConfigField) =>
  sources.get(field) ?? 'a flag or environment variable';

/** The settings flags and variables set, checked. An error names what set the invalid one. */
export function checkOverrides(overrides: unknown, sources: Sources): CheckedConfigPatch {
  return checked(overrides, (field) =>
    field?.includes('.') ? `Invalid ${sourceIn(sources, field as ConfigField)}` : 'Invalid setting',
  );
}

/** A warning for each setting of the file this bridge doesn't know. */
export const unknownSettingWarnings = (file: ConfigFile, location: string): string[] =>
  file.names.map((name) => `${name}: unknown setting in ${location}, ignored`);

/**
 * The configuration of a start (docs/usage/configuration.md): defaults, then the config file, then
 * flags and environment variables. `sources` names what sets each of those (`--tcp-port`).
 * Rejects with a {@link ConfigError}.
 */
export async function loadConfig(
  store: ConfigStore,
  overridesPatch: unknown,
  sources: Sources = new Map(),
): Promise<LoadedConfig> {
  const sourceOf = (field: ConfigField) => sourceIn(sources, field);
  const read = await readConfigFile(store);
  const { file } = read;
  const overrides = checkOverrides(overridesPatch, sources);
  const config = startConfig(file, overrides);
  try {
    assertDistinctPorts(config);
  } catch (error) {
    throw new ConfigError(`Invalid setting: ${errorMessage(error)}`, { cause: error });
  }
  const warnings = [...read.warnings, ...unknownSettingWarnings(read, store.location)];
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
