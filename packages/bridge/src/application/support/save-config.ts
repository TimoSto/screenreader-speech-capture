import {
  applyPatch,
  configFields,
  mergePatch,
  sameSetting,
  settingsOf,
  startConfig,
  withUnknownSettings,
  type CheckedConfigPatch,
  type Config,
  type ConfigField,
  type ConfigPatch,
} from '../../domain/config/index.js';
import { invalidField } from '../../domain/errors.js';
import type { ConfigStore } from '../ports/out/config-store.js';
import type { HostCheck } from '../ports/out/host-check.js';
import type { Logger } from '../ports/out/logger.js';
import { readConfigFile } from './read-config-file.js';

export interface SaveConfigDeps {
  store: ConfigStore;
  logger: Pick<Logger, 'warn'>;
  /** The configuration in use: defaults, config file, environment and flags. */
  active: Config;
  /** Checks a changed `tcp.host` or `http.host` before it is saved. Without it, hosts aren't checked. */
  hostCheck?: HostCheck | undefined;
  /** Settings a flag or an environment variable sets at startup, with what sets them. */
  pinned?: ReadonlyMap<ConfigField, string> | undefined;
}

/**
 * Warns for each patched setting that a flag or an environment variable still wins on the next
 * start (`source` says which). Returns the patched settings nothing pins.
 */
export function warnPinned(
  patched: Map<ConfigField, unknown>,
  pinned: ReadonlyMap<ConfigField, string> | undefined,
  location: string,
  warn: (message: string) => void,
): Map<ConfigField, unknown> {
  const free = new Map<ConfigField, unknown>();
  for (const [field, value] of patched) {
    const source = pinned?.get(field);
    if (source === undefined) free.set(field, value);
    else warn(`${field}: saved to ${location}, but ${source} overrides it on the next start`);
  }
  return free;
}

/** Rejects a changed host this machine can't listen on: the next start would fail on it. */
async function checkHosts(hostCheck: HostCheck | undefined, changes: ConfigPatch, base: Config) {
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
 * start: changes made to the file meanwhile stay (docs/usage/configuration.md#changing-settings).
 * Resolves with the patch's changes and the configuration the next start will use. The file is
 * written first: if that fails, nothing has changed.
 */
export async function saveConfigPatch(
  deps: SaveConfigDeps,
  patch: unknown,
): Promise<{ changes: CheckedConfigPatch; merged: Config }> {
  const { store, logger, active, pinned, hostCheck } = deps;
  const { file: onDisk, unknown, warnings } = await readConfigFile(store);
  for (const warning of warnings) logger.warn(warning);
  // What the next start uses: defaults, the file, and the settings a flag or variable pins.
  const base = startConfig(onDisk, settingsOf(active, pinned?.keys() ?? []));
  const { changes, merged } = applyPatch(base, patch);
  await checkHosts(hostCheck, changes, base);

  const saved = configFields(onDisk);
  const patched = configFields(changes);
  if ([...patched].some(([field, value]) => !sameSetting(saved.get(field), value))) {
    const file = mergePatch(onDisk, changes);
    await store.save(withUnknownSettings(file, unknown), (warning) => logger.warn(warning));
  }
  return { changes, merged };
}
