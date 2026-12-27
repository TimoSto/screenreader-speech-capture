import { URL_SETTING } from './bridge-url.js';
import type { Setting } from './config-value.js';
import { ClientConfigError } from './errors.js';
import { OUTPUT_SETTING, type OutputFormat } from './output-format.js';

/** Environment variable that points the client at a different config file. */
export const CONFIG_PATH_ENV = 'SR_SPEECH_CLIENT_CONFIG';

/** Settings stored in the client's config file. */
export interface ClientConfig {
  url?: string;
  /** The CLI's output without `--json`. */
  output?: OutputFormat;
}

/**
 * What a config file holds, unchecked: {@link storedValue} checks a setting when it is used, so an
 * invalid one only fails the calls that use it.
 */
export type StoredSettings = Readonly<Record<string, unknown>>;

/** Checks that the parsed content of a config file is an object. `origin` names the file in errors. */
export function parseStoredSettings(raw: unknown, origin: string): StoredSettings {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new ClientConfigError(`The client config file ${origin} must contain a JSON object`);
  }
  return raw as StoredSettings;
}

/** One stored setting, checked and normalised; `undefined` if it isn't stored. */
export function storedValue(
  settings: StoredSettings,
  key: ConfigKey,
  origin: string,
): string | undefined {
  const value = settings[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new ClientConfigError(`"${key}" in the client config file ${origin} must be a string`);
  }
  return CONFIG_KEYS[key].normalize(value, `"${key}" in ${origin}`);
}

/** The stored keys that this version doesn't know. */
export function unknownClientConfigKeys(settings: StoredSettings): string[] {
  return Object.keys(settings).filter((key) => !Object.hasOwn(CONFIG_KEYS, key));
}

/** Keys the client config stores: each one's env variable, default and check. */
export const CONFIG_KEYS = {
  url: URL_SETTING,
  output: OUTPUT_SETTING,
} as const satisfies Record<keyof ClientConfig, Setting>;

export type ConfigKey = keyof typeof CONFIG_KEYS;

/** Checks a key name given by a user. */
export function parseConfigKey(key: string): ConfigKey {
  if (Object.hasOwn(CONFIG_KEYS, key)) return key as ConfigKey;
  throw new ClientConfigError(
    `Unknown config key "${key}". Known keys: ${Object.keys(CONFIG_KEYS).join(', ')}.`,
  );
}
