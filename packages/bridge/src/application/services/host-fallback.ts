import {
  DEFAULT_CONFIG,
  LISTEN_HOST_FIELDS,
  configFields,
  mergeConfig,
  settingsOf,
  showSetting,
  type Config,
  type ConfigField,
  type ConfigPatch,
} from '../../domain/config/index.js';
import type { UsableConfig } from '../ports/in/prepare-config.js';
import type { HostCheck } from '../ports/out/host-check.js';

/**
 * The way to correct a saved host, for the warning. The composition root supplies it, as it knows the
 * flags and the API.
 */
export type HostFix = (field: ConfigField) => string;

/**
 * Replaces a listen host the config file saved and this machine can't bind (a typo, a changed VM
 * address) with its default, for this run only, with a warning (returned, for the caller to log): the bridge then starts, and its
 * API can fix the file. The file isn't changed. A host a flag or an environment variable sets is
 * left as it is, and fails the start like any other explicit setting.
 * See docs/implementation/decisions.md#a-saved-host-that-cannot-be-bound-falls-back-to-its-default.
 */
export async function fallBackFromUnusableHosts(
  config: Config,
  file: ConfigPatch,
  pinned: ReadonlyMap<ConfigField, string>,
  hostCheck: HostCheck,
  howToFix: HostFix,
): Promise<UsableConfig> {
  const saved = configFields(file);
  const used = configFields(config);
  const defaults = configFields(DEFAULT_CONFIG);
  const warnings: string[] = [];
  let result = config;
  for (const field of LISTEN_HOST_FIELDS) {
    if (pinned.has(field) || !saved.has(field)) continue;
    const host = used.get(field);
    if (typeof host !== 'string') continue;
    const problem = await hostCheck.cannotListen(host);
    if (problem === undefined) continue;
    warnings.push(
      `The saved ${field} ${showSetting(host)} cannot be used (${problem}). Using the default ` +
        `${showSetting(defaults.get(field))} for this run. The config file is unchanged: ${howToFix(field)}.`,
    );
    result = mergeConfig(result, settingsOf(DEFAULT_CONFIG, [field]));
  }
  return { config: result, warnings };
}
