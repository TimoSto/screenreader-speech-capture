import type { ClientConfig, StoredSettings } from '../../../domain/client-config.js';

/** A change to the stored config: a value sets the key, `undefined` removes it, others stay. */
export type ClientConfigPatch = { [K in keyof ClientConfig]?: ClientConfig[K] | undefined };

/** Where the client's per-user settings live (driven port). */
export interface ClientConfigStore {
  /** Human-readable location, shown by `config path` and in errors. */
  readonly location: string;
  /**
   * The stored settings, with their values unchecked (`storedValue` does that). Empty if nothing is
   * stored yet. `onWarning` hears of what is ignored: a setting this version doesn't know. Rejects
   * with `ClientConfigError` if the store can't be read.
   */
  load(onWarning?: (message: string) => void): Promise<StoredSettings>;
  /**
   * Applies a patch: a value sets the key, `undefined` removes it. Rejects with
   * `ClientConfigError` if the stored settings can't be read or written.
   */
  save(patch: ClientConfigPatch): Promise<void>;
}
