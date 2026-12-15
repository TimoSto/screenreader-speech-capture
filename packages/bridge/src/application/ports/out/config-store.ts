import type { ConfigPatch } from '../../../domain/config/index.js';

/**
 * The config file can't be read, parsed or written. The message names the file and says why: it is
 * shown to the user as it is.
 */
export class ConfigStoreError extends Error {
  override readonly name = 'ConfigStoreError';
}

/** The config file. */
export interface ConfigStore {
  /** Location of the config file, for log messages. */
  readonly location: string;
  /**
   * The saved (partial) configuration, or `undefined` if there is no file yet. `onWarning` gets
   * what the user should know about the file, for the bridge log. Rejects with a
   * `ConfigStoreError` if there is a file that can't be read or parsed.
   */
  load(onWarning?: (message: string) => void): Promise<unknown>;
  /**
   * Saves the file's own settings (never values from flags or environment variables).
   * `onWarning` as for `load`. Rejects with a `ConfigStoreError` if the file can't be written;
   * then the saved settings are unchanged.
   */
  save(file: ConfigPatch, onWarning?: (message: string) => void): Promise<void>;
}
