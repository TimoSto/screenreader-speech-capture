import type { ConfigPatch } from '../../../domain/config/index.js';

/** The config file. */
export interface ConfigStore {
  /** Location of the config file, for log messages. */
  readonly location: string;
  /**
   * The saved (partial) configuration, or `undefined` if there is no file yet. `onWarning` gets
   * what the user should know about the file, for the bridge log.
   */
  load(onWarning?: (message: string) => void): Promise<unknown>;
  /**
   * Saves the file's own settings (never values from flags or environment variables).
   * `onWarning` as for `load`.
   */
  save(file: ConfigPatch, onWarning?: (message: string) => void): Promise<void>;
}
