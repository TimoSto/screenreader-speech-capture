import type { Config, ConfigField } from '../../../domain/config/index.js';
import type { LoadedConfig } from './load-config.js';

/** A setting from flags, the environment or the config file is invalid. Nothing was started. */
export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

/** The configuration of a run, and what to warn about it. */
export interface UsableConfig {
  readonly config: Config;
  readonly warnings: string[];
}

/** The configuration before the bridge runs: reading it for a start, and `--save-config`. */
export interface PrepareConfig {
  /**
   * The configuration of a start: defaults, the config file, then flags and environment variables
   * (`sources` names what sets each, for example `--tcp-port`). Rejects with a `ConfigError`.
   */
  load(overrides: unknown, sources?: ReadonlyMap<ConfigField, string>): Promise<LoadedConfig>;
  /**
   * The loaded configuration with each saved listen host this machine can't bind replaced by its
   * default for this run, with a warning for each. The config file isn't changed.
   */
  useUsableHosts(loaded: LoadedConfig): Promise<UsableConfig>;
  /**
   * Saves `patch` to the config file without starting the bridge (`--save-config`), with the
   * checks of `PUT /api/v1/config`. `pinned` are the settings an environment variable sets.
   * Rejects with a `ConfigError`, with `invalid` naming an invalid setting, or with the
   * error of writing the file. `onWarning` gets each warning as it comes (an unknown setting in
   * the file, a setting an environment variable overrides), also before a rejection.
   */
  save(
    patch: unknown,
    pinned: ReadonlyMap<ConfigField, string>,
    onWarning: (message: string) => void,
  ): Promise<void>;
}
