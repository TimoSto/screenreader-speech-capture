import type {
  Config,
  ConfigField,
  ConfigPatch,
  UnknownSettings,
} from '../../../domain/config/index.js';

/** A setting from flags, the environment or the config file is invalid. Nothing was started. */
export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

/** The configuration of a start, and what to say and keep about where it came from. */
export interface LoadedConfig {
  /** The configuration to use: defaults, then the config file, then flags and variables. */
  config: Config;
  /** The config file's own settings, without those this bridge doesn't know. */
  file: ConfigPatch;
  /** The file's settings this bridge doesn't know. */
  unknownSettings: UnknownSettings;
  /** Settings a flag or an environment variable sets, with what sets each (`--tcp-port`). */
  pinned: ReadonlyMap<ConfigField, string>;
  /** To be logged: there is no log yet while loading, it is built from `config`. */
  warnings: string[];
}
