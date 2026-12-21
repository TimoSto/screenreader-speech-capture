import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import {
  LISTEN_HOST_FIELDS,
  applyPatch,
  assertDistinctPorts,
  configFields,
  mergePatch,
  sameSetting,
  startConfig,
  validatePatch,
  withUnknownSettings,
  type CheckedConfigPatch,
  type Config,
  type ConfigField,
  type ConfigPatch,
} from '../../domain/config/index.js';
import { AppError, invalidField } from '../../domain/errors.js';
import { ConfigError } from '../ports/in/prepare-config.js';
import type { ConfigStore } from '../ports/out/config-store.js';
import type { HostCheck } from '../ports/out/host-check.js';
import type { ConfigFile } from './read-config-file.js';

export interface SaveConfigDeps {
  store: ConfigStore;
  onWarning: (message: string) => void;
  /** Checks a changed `tcp.host` or `http.host` before it is saved. */
  hostCheck: HostCheck;
}

/**
 * Warns for each patched setting that a flag or an environment variable still wins on the next
 * start (`source` says which). Returns the patched settings nothing pins.
 */
export function warnPinned(
  patched: Map<ConfigField, unknown>,
  pinned: ReadonlyMap<ConfigField, string>,
  location: string,
  warn: (message: string) => void,
): Map<ConfigField, unknown> {
  const free = new Map<ConfigField, unknown>();
  for (const [field, value] of patched) {
    const source = pinned.get(field);
    if (source === undefined) free.set(field, value);
    else warn(`${field}: saved to ${location}, but ${source} overrides it on the next start`);
  }
  return free;
}

/**
 * `applyPatch`, telling apart who is at fault: two ports that already collide before the patch are
 * the config file's (a `ConfigError`), unless the patch itself is invalid.
 */
function applyToFile(base: Config, patch: unknown, location: string) {
  try {
    return applyPatch(base, patch);
  } catch (error) {
    validatePatch(patch);
    try {
      assertDistinctPorts(base);
    } catch (cause) {
      const field = cause instanceof AppError ? cause.details?.field?.toString() : undefined;
      throw new ConfigError(
        `Invalid setting in the config file ${location}: ${errorMessage(cause)}`,
        { cause },
        field,
      );
    }
    throw error;
  }
}

/** Rejects a changed host this machine can't listen on: the next start would fail on it. */
async function checkHosts(hostCheck: HostCheck, changes: ConfigPatch, base: Config) {
  for (const field of LISTEN_HOST_FIELDS) {
    const host = configFields(changes).get(field);
    if (typeof host !== 'string' || host === configFields(base).get(field)) continue;
    const problem = await hostCheck.cannotListen(host);
    if (problem !== undefined) throw invalidField(field, problem);
  }
}

/**
 * Validates `patch` and saves it on top of `current`, the config file as it is now, not as it was
 * at the start: changes made to the file meanwhile stay
 * (docs/usage/configuration.md#changing-settings). `overrides` are the settings flags and variables
 * set: the next start uses them too, so the patch must fit them.
 * Resolves with the patch's changes and the configuration the next start will use. The file is
 * written first: if that fails, nothing has changed.
 */
export async function saveConfigPatch(
  deps: SaveConfigDeps,
  current: ConfigFile,
  overrides: CheckedConfigPatch,
  patch: unknown,
): Promise<{ changes: CheckedConfigPatch; merged: Config }> {
  const { store, onWarning, hostCheck } = deps;
  const { file: onDisk, unknown } = current;
  const base = startConfig(onDisk, overrides);
  const { changes, merged } = applyToFile(base, patch, store.location);
  await checkHosts(hostCheck, changes, base);

  const saved = configFields(onDisk);
  const patched = configFields(changes);
  if ([...patched].some(([field, value]) => !sameSetting(saved.get(field), value))) {
    const file = mergePatch(onDisk, changes);
    await store.save(withUnknownSettings(file, unknown), onWarning);
  }
  return { changes, merged };
}
