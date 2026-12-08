import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import {
  splitUnknownSettings,
  validatePatch,
  type CheckedConfigPatch,
} from '../../domain/config/index.js';
import { AppError } from '../../domain/errors.js';
import { ConfigError } from '../ports/in/prepare-config.js';
import type { ConfigStore } from '../ports/out/config-store.js';

/** `patch` checked, with an error that says where the bad setting came from. */
export function checked(
  patch: unknown,
  origin: (field: string | undefined) => string,
): CheckedConfigPatch {
  try {
    return validatePatch(patch);
  } catch (error) {
    const field = error instanceof AppError ? (error.details?.field as string) : undefined;
    throw new ConfigError(`${origin(field)}: ${errorMessage(error)}`, { cause: error });
  }
}

/** The config file's own settings as they are now, checked. Rejects with a {@link ConfigError}. */
export async function readConfigFile(store: ConfigStore) {
  const warnings: string[] = [];
  let loaded: unknown;
  try {
    loaded = await store.load((message) => warnings.push(message));
  } catch (error) {
    throw new ConfigError(errorMessage(error), { cause: error });
  }
  const { known, unknown, names } = splitUnknownSettings(loaded);
  const file = checked(known, () => `Invalid setting in the config file ${store.location}`);
  return { file, unknown, names, warnings };
}
