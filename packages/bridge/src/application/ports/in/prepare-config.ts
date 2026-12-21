import type {
  CheckedConfigPatch,
  Config,
  ConfigField,
  ConfigPatch,
} from '../../../domain/config/index.js';

/** A setting from flags, the environment or the config file is invalid. Nothing was started. */
export class ConfigError extends Error {
  override readonly name = 'ConfigError';

  constructor(
    message: string,
    options?: ErrorOptions,
    /** The invalid setting (`tcp.port`), if the error is about one. */
    readonly field?: string,
  ) {
    super(message, options);
  }
}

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

/** The configuration of a run, and what to warn about it. */
export interface UsableConfig {
  readonly config: Config;
  readonly warnings: string[];
}

/** The settings environment variables hold, and which variable sets each. */
export interface EnvironmentSettings {
  readonly settings: unknown;
  readonly sources: ReadonlyMap<ConfigField, string>;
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
   * checks of `PUT /api/v1/config`: on top of the file and the `environment`, which the next start
   * uses too. Rejects with a `ConfigError` (also for an invalid variable), with `invalid` naming an invalid setting, or with the
   * error of writing the file. `onWarning` gets each warning as it comes (an unknown setting in
   * the file, a setting an environment variable overrides), also before a rejection.
   */
  save(
    patch: unknown,
    environment: EnvironmentSettings,
    onWarning: (message: string) => void,
  ): Promise<void>;
}
