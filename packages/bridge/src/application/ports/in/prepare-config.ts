import type { Config, ConfigField } from '../../../domain/config/index.js';
import type { Logger } from '../out/logger.js';
import type { LoadedConfig } from './load-config.js';

/** The configuration before the bridge runs: reading it for a start, and `--save-config`. */
export interface PrepareConfig {
  /**
   * The configuration of a start: defaults, the config file, then flags and environment variables
   * (`sources` names what sets each, for example `--tcp-port`). Rejects with a `ConfigError`.
   */
  load(overrides: unknown, sources?: ReadonlyMap<ConfigField, string>): Promise<LoadedConfig>;
  /**
   * The loaded configuration with each saved listen host this machine can't bind replaced by its
   * default for this run, with a warning. The config file isn't changed.
   */
  useUsableHosts(loaded: LoadedConfig, logger: Logger): Promise<Config>;
  /**
   * Saves `patch` to the config file without starting the bridge (`--save-config`), with the
   * checks of `PUT /api/v1/config`. `pinned` are the settings an environment variable sets.
   * Rejects with a `ConfigError`, with `INVALID_REQUEST` naming an invalid setting, or with the
   * error of writing the file.
   */
  save(patch: unknown, pinned: ReadonlyMap<ConfigField, string>, logger: Logger): Promise<void>;
}
