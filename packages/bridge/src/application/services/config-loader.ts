import {
  assertDistinctPorts,
  configFields,
  DEFAULT_CONFIG,
  mergeConfig,
  overriddenFields,
  splitUnknownSettings,
  validatePatch,
  type ConfigField,
  type ConfigPatch,
} from '../../domain/config/index.js';
import { AppError } from '../../domain/errors.js';
import { ConfigError, type LoadedConfig } from '../ports/in/load-config.js';
import type { ConfigStore } from '../ports/out/config-store.js';

const show = (value: unknown) => JSON.stringify(value);

/** `patch` checked, with an error that says where the bad setting came from. */
function checked(patch: unknown, origin: (field: string | undefined) => string): ConfigPatch {
  try {
    return validatePatch(patch);
  } catch (error) {
    const field = error instanceof AppError ? (error.details?.field as string) : undefined;
    throw new ConfigError(`${origin(field)}: ${(error as Error).message}`, { cause: error });
  }
}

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
  let loaded: unknown;
  const warnings: string[] = [];
  try {
    loaded = await store.load((message) => warnings.push(message));
  } catch (error) {
    throw new ConfigError((error as Error).message, { cause: error });
  }
  const { known, unknown, names } = splitUnknownSettings(loaded);
  const file = checked(known, () => `Invalid setting in the config file ${store.location}`);
  const overrides = checked(overridesPatch, (field) =>
    field?.includes('.') ? `Invalid ${sourceOf(field as ConfigField)}` : 'Invalid setting',
  );
  const config = mergeConfig(mergeConfig(DEFAULT_CONFIG, file), overrides);
  try {
    assertDistinctPorts(config);
  } catch (error) {
    throw new ConfigError(`Invalid setting: ${(error as Error).message}`, { cause: error });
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
