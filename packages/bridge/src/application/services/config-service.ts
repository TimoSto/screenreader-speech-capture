import {
  applyPatch,
  configFields,
  mergeConfig,
  type CheckedConfigPatch,
  type Config,
  type ConfigField,
} from '../../domain/config/index.js';
import type { ManageConfig } from '../ports/in/manage-config.js';
import type { ConfigStore } from '../ports/out/config-store.js';
import type { HostCheck } from '../ports/out/host-check.js';
import type { Logger } from '../ports/out/logger.js';
import { overriddenWarning, same, saveConfigPatch, show } from '../support/save-config.js';
import type { StartupConfig } from '../contracts/startup-config.js';

interface ConfigServiceDeps {
  store: ConfigStore;
  logger: Logger;
  /** The configuration in use: defaults, config file, environment and flags. */
  active: Config;
  /** Checks a changed `tcp.host` or `http.host` before it is saved. Without it, hosts aren't checked. */
  hostCheck?: HostCheck | undefined;
  /**
   * Settings a flag or an environment variable sets at startup, with what sets them (for
   * example `--tcp-port`). They win over the file again on the next start.
   */
  pinned?: ReadonlyMap<ConfigField, string>;
}

/**
 * The configuration (`GET` / `PUT /api/v1/config`). The configuration in use never changes while
 * the bridge runs: an update is saved to the config file and takes effect on the next start
 * (docs/usage/configuration.md#changing-settings). The one exception is a TCP port chosen at
 * startup (`adopt`), before the API answers.
 */
export class ConfigService implements ManageConfig, StartupConfig {
  #active: Config;
  /** The configuration in use with every update since the start on top: what is saved. */
  #saved: Config;
  #queue: Promise<unknown> = Promise.resolve();

  readonly #deps: ConfigServiceDeps;

  constructor(deps: ConfigServiceDeps) {
    this.#deps = deps;

    this.#active = deps.active;
    this.#saved = deps.active;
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
    applyPatch(this.#saved, patch);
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

  /** Saves `patch` (see {@link saveConfigPatch}) and remembers what the next start will use. */
  async #save(patch: unknown): Promise<CheckedConfigPatch> {
    const { changes, merged } = await saveConfigPatch(
      { ...this.#deps, active: this.#active },
      patch,
    );
    this.#saved = merged;
    return changes;
  }

  #log(patched: Map<ConfigField, unknown>) {
    const { logger, pinned, store } = this.#deps;
    const running = configFields(this.#active);
    for (const [field, value] of patched) {
      const source = pinned?.get(field);
      if (source !== undefined) {
        logger.warn(overriddenWarning(field, source, store.location));
      } else if (!same(value, running.get(field))) {
        logger.info(`${field}: ${show(running.get(field))} → ${show(value)} on the next start`);
      }
    }
  }
}
