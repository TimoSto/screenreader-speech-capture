import type { Config, ConfigPatch } from '../../domain/config/index.js';

/**
 * What startup may do to the configuration, before the HTTP API answers. Services only: adapters
 * get `ManageConfig`, where the configuration in use never changes.
 */
export interface StartupConfig {
  /** The configuration in use. */
  get(): Config;
  /**
   * Throws an `invalid` `AppError` naming the field if `patch` is not valid on top of the
   * saved configuration (field rules, distinct ports). Saves nothing.
   */
  check(patch: ConfigPatch): void;
  /**
   * Makes `port`, which the TCP listener is bound to, the `tcp.port` in use, without saving it.
   * Only before the HTTP API listens: nobody has read the configuration yet. The only setting that
   * can change: the others were handed out when the bridge was built. Throws an `invalid`
   * `AppError` if `port` is not a valid port.
   */
  useTcpPort(port: number): void;
  /** Saves `patch` for the next start (`ManageConfig.update`). */
  update(patch: ConfigPatch): Promise<Config>;
}
