import type { Config } from '../../../domain/config/index.js';

export interface ManageConfig {
  /** The configuration in use. It doesn't change while the bridge runs. */
  get(): Config;
  /**
   * The configuration the next start will use: the config file as it is now, with the flags and
   * variables of this start on top. A saved host the bridge replaced for this run is still the
   * saved one here. If the file can't be read or has an
   * invalid setting, resolves with what was last read or
   * saved.
   */
  getSaved(): Promise<Config>;
  /**
   * The settings a flag or an environment variable sets, by dotted path (`tcp.port`), with what
   * sets each (`--tcp-port`). They win over the config file on every start.
   */
  overrides(): Readonly<Record<string, string>>;
  /**
   * Validates and saves a partial configuration, one update at a time. It takes effect on the
   * next start. Resolves with the configuration that will be in use then, unless a flag or an
   * environment variable overrides a setting. Rejects with `invalid` naming the field, or with
   * `unavailable` if the config file can't be read, is invalid or can't be written (the message
   * says why); then nothing changed.
   */
  update(patch: unknown): Promise<Config>;
}
