import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import {
  splitUnknownSettings,
  validatePatch,
  type CheckedConfigPatch,
} from '../../domain/config/index.js';
import { AppError } from '../../domain/errors.js';
import { ConfigError } from '../ports/in/prepare-config.js';
import { ConfigStoreError, type ConfigStore } from '../ports/out/config-store.js';

/** `patch` checked, with an error that says where the bad setting came from. */
export function checked(
  patch: unknown,
  origin: (field: string | undefined) => string,
): CheckedConfigPatch {
  try {
    return validatePatch(patch);
  } catch (error) {
    const field = error instanceof AppError ? error.details?.field?.toString() : undefined;
    throw new ConfigError(`${origin(field)}: ${errorMessage(error)}`, { cause: error }, field);
  }
}

/** The config file as it was read, with the settings this bridge doesn't know kept apart. */
export type ConfigFile = Awaited<ReturnType<typeof readConfigFile>>;

/** The config file's own settings as they are now, checked. Rejects with a {@link ConfigError}. */
export async function readConfigFile(store: ConfigStore) {
  const warnings: string[] = [];
  let loaded: unknown;
  try {
    loaded = await store.load((message) => warnings.push(message));
  } catch (error) {
    if (!(error instanceof ConfigStoreError)) throw error;
    throw new ConfigError(error.message, { cause: error });
  }
  const { known, unknown, names } = splitUnknownSettings(loaded);
  const file = checked(known, () => `Invalid setting in the config file ${store.location}`);
  return { file, unknown, names, warnings };
}
