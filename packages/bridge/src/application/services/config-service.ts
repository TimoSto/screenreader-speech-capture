import {
  applyPatch,
  configFields,
  mergeConfig,
  sameSetting,
  showSetting,
  startConfig,
  validatePatch,
  type CheckedConfigPatch,
  type Config,
  type ConfigField,
} from '../../domain/config/index.js';
import { AppError } from '../../domain/errors.js';
import type { LoadedConfig } from '../ports/in/prepare-config.js';
import type { ManageConfig } from '../ports/in/manage-config.js';
import { ConfigError } from '../ports/in/prepare-config.js';
import { ConfigStoreError, type ConfigStore } from '../ports/out/config-store.js';
import type { HostCheck } from '../ports/out/host-check.js';
import type { Logger } from '../ports/out/logger.js';
import { readConfigFile } from '../support/read-config-file.js';
import { saveConfigPatch, warnPinned } from '../support/save-config.js';
import type { StartupConfig } from '../contracts/startup-config.js';

interface ConfigServiceDeps {
  store: ConfigStore;
  logger: Logger;
  /**
   * What the bridge was started with. `pinned` settings win over the file again on the next start.
   */
  loaded: Pick<LoadedConfig, 'config' | 'overrides' | 'pinned'>;
  /**
   * The configuration in use: the loaded one, with a saved host this machine can't bind replaced
   * for this run.
   */
  active: Config;
  /** Checks a changed `tcp.host` or `http.host` before it is saved. */
  hostCheck: HostCheck;
}

/**
 * The configuration (`GET` / `PUT /api/v1/config`). The configuration in use never changes while
 * the bridge runs: an update is saved to the config file and takes effect on the next start
 * (docs/usage/configuration.md#changing-settings). The one exception is a TCP port chosen at
 * startup (`useTcpPort`), before the API answers.
 */
export class ConfigService implements ManageConfig, StartupConfig {
  #active: Config;
  /** What the next start uses, as of the last time the config file was read or saved. */
  #saved: Config;
  #queue: Promise<unknown> = Promise.resolve();

  readonly #deps: ConfigServiceDeps;

  constructor(deps: ConfigServiceDeps) {
    this.#deps = deps;

    this.#active = deps.active;
    this.#saved = deps.loaded.config;
  }

  get(): Config {
    return this.#active;
  }

  getSaved(): Promise<Config> {
    // In the queue: a read that overlaps an update must not put the old settings back into #saved.
    return this.#enqueue(async () => {
      const { store, logger, loaded } = this.#deps;
      try {
        const { file } = await readConfigFile(store);
        this.#saved = startConfig(file, loaded.overrides);
      } catch (error) {
        if (!(error instanceof ConfigError)) throw error;
        logger.warn(`${error.message}; the saved view shows the last settings that could be read`);
      }
      return this.#saved;
    });
  }

  overrides(): Readonly<Record<string, string>> {
    return Object.fromEntries(this.#deps.loaded.pinned);
  }

  pinnedBy(field: ConfigField): string | undefined {
    return this.#deps.loaded.pinned.get(field);
  }

  update(patch: unknown): Promise<Config> {
    return this.#enqueue(async () => {
      const changes = await this.#save(patch);
      this.#log(configFields(changes));
      return this.#saved;
    });
  }

  check(patch: unknown): void {
    applyPatch(this.#saved, patch);
  }

  useTcpPort(port: number): void {
    this.#active = mergeConfig(this.#active, validatePatch({ tcp: { port } }));
  }

  /** One read or update at a time: each starts from the result of the one before. */
  #enqueue<T>(run: () => Promise<T>): Promise<T> {
    const result = this.#queue.then(run);
    this.#queue = result.catch(() => undefined);
    return result;
  }

  /**
   * Saves `patch` (see {@link saveConfigPatch}) and remembers what the next start will use. A file
   * the bridge can't read, use or write fails until someone fixes it, so the error is not
   * `unavailable`: it names the file, the invalid setting if there is one, and says why.
   */
  async #save(patch: unknown): Promise<CheckedConfigPatch> {
    const { store, logger, hostCheck, loaded } = this.#deps;
    const onWarning = (message: string) => logger.warn(message);
    try {
      const file = await readConfigFile(store);
      for (const warning of file.warnings) onWarning(warning);
      const { changes, next } = await saveConfigPatch(
        { store, onWarning, hostCheck },
        file,
        loaded.overrides,
        patch,
      );
      this.#saved = next;
      return changes;
    } catch (error) {
      if (error instanceof ConfigError || error instanceof ConfigStoreError) {
        const field = error instanceof ConfigError ? error.field : undefined;
        throw new AppError('config-file', error.message, {
          file: store.location,
          ...(field === undefined ? {} : { field }),
        });
      }
      throw error;
    }
  }

  #log(patched: Map<ConfigField, unknown>) {
    const { logger, loaded, store } = this.#deps;
    const running = configFields(this.#active);
    for (const [field, value] of warnPinned(patched, loaded.pinned, store.location, (m) =>
      logger.warn(m),
    )) {
      if (!sameSetting(value, running.get(field))) {
        logger.info(
          `${field}: ${showSetting(running.get(field))} → ${showSetting(value)} on the next start`,
        );
      }
    }
  }
}
