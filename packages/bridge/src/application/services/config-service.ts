import {
  assertDistinctPorts,
  configFields,
  mergeConfig,
  mergePatch,
  validatePatch,
  withUnknownSettings,
  type Config,
  type ConfigField,
  type ConfigPatch,
  type UnknownSettings,
} from '../../domain/config/index.js';
import type { ManageConfig } from '../ports/in/manage-config.js';
import type { ConfigStore } from '../ports/out/config-store.js';
import type { Logger } from '../ports/out/logger.js';
import type { StartupConfig } from '../support/startup-config.js';

interface ConfigServiceDeps {
  store: ConfigStore;
  logger: Logger;
  /** The configuration in use: defaults, config file, environment and flags. */
  active: Config;
  /** The config file's own settings. */
  file: ConfigPatch;
  /** Settings of the config file this bridge doesn't know. Every save keeps them. */
  unknownSettings?: UnknownSettings;
  /**
   * Settings a flag or an environment variable sets at startup, with what sets them (for
   * example `--tcp-port`). They win over the file again on the next start.
   */
  pinned?: ReadonlyMap<ConfigField, string>;
}

const show = (value: unknown) => JSON.stringify(value);
const same = (a: unknown, b: unknown) => show(a) === show(b);

/**
 * The configuration (`GET` / `PUT /api/v1/config`). The configuration in use never changes while
 * the bridge runs: an update is saved to the config file and takes effect on the next start
 * (docs/usage/configuration.md#changing-settings). The one exception is a TCP port chosen at
 * startup (`adopt`), before the API answers.
 */
export class ConfigService implements ManageConfig, StartupConfig {
  #active: Config;
  #file: ConfigPatch;
  /** The configuration in use with every update since the start on top: what is saved. */
  #saved: Config;
  #queue: Promise<unknown> = Promise.resolve();

  readonly #deps: ConfigServiceDeps;

  constructor(deps: ConfigServiceDeps) {
    this.#deps = deps;

    this.#active = deps.active;
    this.#saved = deps.active;
    this.#file = deps.file;
  }

  get(): Config {
    return this.#active;
  }

  getSaved(): Config {
    return this.#saved;
  }

  overrides(): Readonly<Record<string, string>> {
    return Object.fromEntries(this.#deps.pinned ?? []);
  }

  update(patch: unknown): Promise<Config> {
    return this.#enqueue(async () => {
      const changes = await this.#save(patch);
      this.#log(configFields(changes));
      return this.#saved;
    });
  }

  check(patch: unknown): void {
    this.#validate(patch);
  }

  adopt(patch: unknown): Promise<Config> {
    return this.#enqueue(async () => {
      const changes = await this.#save(patch);
      const before = configFields(this.#active);
      this.#active = mergeConfig(this.#active, changes);
      for (const [field, value] of configFields(changes)) {
        if (same(value, before.get(field))) continue;
        this.#deps.logger.info(
          `${field}: ${show(before.get(field))} → ${show(value)}, saved to ${this.#deps.store.location}`,
        );
      }
      return this.#active;
    });
  }

  /** One at a time: a second update starts from the result of the first. */
  #enqueue<T>(run: () => Promise<T>): Promise<T> {
    const result = this.#queue.then(run);
    this.#queue = result.catch(() => undefined);
    return result;
  }

  /** The valid changes of `patch`, and the saved configuration with them. Throws `AppError`. */
  #validate(patch: unknown): { changes: ConfigPatch; merged: Config } {
    const changes = validatePatch(patch);
    const merged = mergeConfig(this.#saved, changes);
    // A clash names the port the patch changes, not the one it collides with.
    assertDistinctPorts(
      merged,
      [...configFields(changes).keys()].find((field) => field.endsWith('.port')),
    );
    return { changes, merged };
  }

  /** Validates `patch` and saves it. Resolves with its changes. */
  async #save(patch: unknown): Promise<ConfigPatch> {
    const { changes, merged } = this.#validate(patch);

    // Saved first: if the file can't be written, nothing has changed.
    const saved = configFields(this.#file);
    const patched = configFields(changes);
    if ([...patched].some(([field, value]) => !same(saved.get(field), value))) {
      const file = mergePatch(this.#file, changes);
      await this.#deps.store.save(
        withUnknownSettings(file, this.#deps.unknownSettings ?? {}),
        (warning) => this.#deps.logger.warn(warning),
      );
      this.#file = file;
    }
    this.#saved = merged;
    return changes;
  }

  #log(patched: Map<ConfigField, unknown>) {
    const { logger, pinned, store } = this.#deps;
    const running = configFields(this.#active);
    for (const [field, value] of patched) {
      const source = pinned?.get(field);
      if (source !== undefined) {
        logger.warn(
          `${field}: saved to ${store.location}, but ${source} overrides it on the next start`,
        );
      } else if (!same(value, running.get(field))) {
        logger.info(`${field}: ${show(running.get(field))} → ${show(value)} on the next start`);
      }
    }
  }
}
