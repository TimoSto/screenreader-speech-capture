import type { ConfigStore } from '../application/ports/out/config-store.js';
import {
  assertDistinctPorts,
  DEFAULT_CONFIG,
  mergeConfig,
  splitUnknownSettings,
  validatePatch,
  type ConfigField,
  type ConfigPatch,
} from '../domain/config/index.js';
import { AppError } from '../domain/errors.js';

/** A setting from flags, the environment or the config file is invalid. Nothing was started. */
export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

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
 * Defaults, then the config file, then flags and environment variables. Settings of the file this
 * bridge doesn't know are left out of `config` and `file` and returned in `unknown`. The store's
 * `warnings` are returned too: there is no log yet, it is built from the result.
 */
export async function loadConfig(
  store: ConfigStore,
  overridesPatch: unknown,
  sourceOf: (field: ConfigField) => string,
) {
  let saved: unknown;
  const warnings: string[] = [];
  try {
    saved = await store.load((message) => warnings.push(message));
  } catch (error) {
    throw new ConfigError((error as Error).message, { cause: error });
  }
  const { known, unknown, names: ignored } = splitUnknownSettings(saved);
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
  return { config, file, overrides, unknown, ignored, warnings };
}
