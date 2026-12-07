import {
  assertDistinctPorts,
  configFields,
  DEFAULT_CONFIG,
  fromFields,
  mergeConfig,
  mergePatch,
  validatePatch,
  withUnknownSettings,
  type Config,
  type ConfigField,
  type ConfigPatch,
} from '../../domain/config/index.js';
import { invalidField } from '../../domain/errors.js';
import type { ManageConfig } from '../ports/in/manage-config.js';
import type { ConfigStore } from '../ports/out/config-store.js';
import type { HostCheck } from '../ports/out/host-check.js';
import type { Logger } from '../ports/out/logger.js';
import { readConfigFile } from '../support/read-config-file.js';
import type { StartupConfig } from '../ports/internal/startup-config.js';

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
    this.#validate(patch, this.#saved);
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

  /** The valid changes of `patch`, and the configuration with them on top of `base`. */
  #validate(patch: unknown, base: Config): { changes: ConfigPatch; merged: Config } {
    const changes = validatePatch(patch);
    const merged = mergeConfig(base, changes);
    // A clash names the port the patch changes, not the one it collides with.
    assertDistinctPorts(
      merged,
      [...configFields(changes).keys()].find((field) => field.endsWith('.port')),
    );
    return { changes, merged };
  }

  /**
   * What the next start uses if the file is `file`: defaults, the file, and the settings a flag
   * or an environment variable pins (they keep their value from the start).
   */
  #nextStart(file: ConfigPatch): Config {
    const active = configFields(this.#active);
    const pinned = new Map([...(this.#deps.pinned?.keys() ?? [])].map((f) => [f, active.get(f)]));
    return mergeConfig(mergeConfig(DEFAULT_CONFIG, file), fromFields(pinned));
  }

  /** Rejects a changed host this machine can't listen on: the next start would fail on it. */
  async #checkHosts(changes: ConfigPatch, base: Config) {
    const { hostCheck } = this.#deps;
    if (hostCheck === undefined) return;
    for (const field of ['tcp.host', 'http.host'] as const) {
      const host = configFields(changes).get(field);
      if (typeof host !== 'string' || host === configFields(base).get(field)) continue;
      const problem = await hostCheck.cannotListen(host);
      if (problem !== undefined) throw invalidField(field, problem);
    }
  }

  /**
   * Validates `patch` and saves it on top of the config file as it is now, not as it was at the
   * start: changes made to the file meanwhile stay. Resolves with the patch's changes.
   */
  async #save(patch: unknown): Promise<ConfigPatch> {
    const { store, logger } = this.#deps;
    const { file: onDisk, unknown, warnings } = await readConfigFile(store);
    for (const warning of warnings) logger.warn(warning);
    const base = this.#nextStart(onDisk);
    const { changes, merged } = this.#validate(patch, base);
    await this.#checkHosts(changes, base);

    // Saved first: if the file can't be written, nothing has changed.
    const saved = configFields(onDisk);
    const patched = configFields(changes);
    if ([...patched].some(([field, value]) => !same(saved.get(field), value))) {
      const file = mergePatch(onDisk, changes);
      await store.save(withUnknownSettings(file, unknown), (warning) => logger.warn(warning));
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
