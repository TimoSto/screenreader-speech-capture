import type {
  CheckedConfigPatch,
  Config,
  ConfigField,
  ConfigPatch,
} from '../../../domain/config/index.js';

/** The configuration of a start, and what to say and keep about where it came from. */
export interface LoadedConfig {
  /** The configuration to use: defaults, then the config file, then flags and variables. */
  config: Config;
  /** The config file's own settings, without those this bridge doesn't know. */
  file: ConfigPatch;
  /** The settings flags and environment variables set. They win over the file on every start. */
  overrides: CheckedConfigPatch;
  /** What sets each of the `overrides` (`--tcp-port`). */
  pinned: ReadonlyMap<ConfigField, string>;
  /** To be logged: there is no log yet while loading, it is built from `config`. */
  warnings: string[];
}
