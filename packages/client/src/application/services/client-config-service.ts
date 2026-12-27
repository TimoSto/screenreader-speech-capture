import {
  CONFIG_KEYS,
  parseConfigKey,
  storedValue,
  type ConfigKey,
  type StoredSettings,
} from '../../domain/client-config.js';
import { overridesStored, pickValue, type ValueSources } from '../../domain/config-value.js';
import { ClientConfigError } from '../../domain/errors.js';
import type {
  ConfigValue,
  ExplicitValues,
  ManageClientConfig,
  SetResult,
} from '../ports/in/manage-client-config.js';
import type { ClientConfigStore } from '../ports/out/client-config-store.js';

interface ClientConfigServiceDeps {
  store: ClientConfigStore;
  /** The settings' environment variables (`SR_SPEECH_URL`, …), read once by the composition root. */
  env?: Partial<Record<ConfigKey, string | undefined>>;
  /** Hears what the stored settings hold that is ignored. */
  warn?: (message: string) => void;
}

export class ClientConfigService implements ManageClientConfig {
  readonly #deps: ClientConfigServiceDeps;

  constructor(deps: ClientConfigServiceDeps) {
    this.#deps = deps;
  }

  get location(): string {
    return this.#deps.store.location;
  }

  async get(key: string, explicit: ExplicitValues = {}): Promise<ConfigValue> {
    const k = parseConfigKey(key);
    return this.#resolve(k, explicit, await this.#loadFor([k], explicit));
  }

  async list(explicit: ExplicitValues = {}): Promise<ConfigValue[]> {
    const keys = Object.keys(CONFIG_KEYS) as ConfigKey[];
    const stored = await this.#loadFor(keys, explicit);
    const values: ConfigValue[] = [];
    const invalid: ClientConfigError[] = [];
    for (const k of keys) {
      try {
        values.push(this.#resolve(k, explicit, stored));
      } catch (error) {
        if (!(error instanceof ClientConfigError)) throw error;
        invalid.push(error);
      }
    }
    const [first, ...others] = invalid;
    if (first === undefined) return values;
    if (others.length === 0) throw first;
    throw new ClientConfigError(invalid.map((error) => error.message).join('\n'));
  }

  async set(key: string, value: string): Promise<SetResult> {
    const k = parseConfigKey(key);
    const normalized = CONFIG_KEYS[k].normalize(value);
    await this.#deps.store.save({ [k]: normalized });
    const shadowed = overridesStored({ env: this.#deps.env?.[k] });
    return { key: k, value: normalized, ...(shadowed ? { shadowedBy: 'env' as const } : {}) };
  }

  async unset(key: string): Promise<{ key: ConfigKey }> {
    const k = parseConfigKey(key);
    await this.#deps.store.save({ [k]: undefined });
    return { key: k };
  }

  #sources(k: ConfigKey, explicit: ExplicitValues): ValueSources {
    return { explicit: explicit[k], env: this.#deps.env?.[k] };
  }

  /** The stored settings, read only if one of `keys` can come from them. */
  async #loadFor(keys: readonly ConfigKey[], explicit: ExplicitValues): Promise<StoredSettings> {
    if (keys.every((k) => overridesStored(this.#sources(k, explicit)))) return {};
    return this.#deps.store.load(this.#deps.warn);
  }

  /** Checks the stored value only if it is the one to use. */
  #resolve(k: ConfigKey, explicit: ExplicitValues, settings: StoredSettings): ConfigValue {
    const sources = this.#sources(k, explicit);
    const stored = overridesStored(sources) ? undefined : storedValue(settings, k, this.location);
    return { key: k, ...pickValue(CONFIG_KEYS[k], { ...sources, stored }) };
  }
}
