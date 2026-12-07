import type { Config, ConfigPatch } from '../../../domain/config/index.js';

/**
 * What startup may do to the configuration, before the HTTP API answers. Services only: adapters
 * get `ManageConfig`, where the configuration in use never changes.
 */
export interface StartupConfig {
  /** The configuration in use. */
  get(): Config;
  /**
   * Throws an `INVALID_REQUEST` `AppError` naming the field if `patch` is not valid on top of the
   * saved configuration (field rules, distinct ports). Saves nothing.
   */
  check(patch: ConfigPatch): void;
  /**
   * Saves `patch` like `ManageConfig.update` and makes it part of the configuration in use. Only
   * before the HTTP API listens: nobody has read the configuration yet. Rejects like `update`;
   * then the configuration in use is unchanged.
   */
  adopt(patch: ConfigPatch): Promise<Config>;
}
