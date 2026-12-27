import {
  DEFAULT_CONFIG,
  LISTEN_HOST_FIELDS,
  configFields,
  mergeConfig,
  settingsOf,
  showSetting,
  validatePatch,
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
 * Never a field's default: that of `http.host` is every interface, which can be more than the saved
 * host allowed, and the API has no authentication.
 */
const FALLBACK_HOST = '127.0.0.1';
const FALLBACK = mergeConfig(
  DEFAULT_CONFIG,
  validatePatch({ tcp: { host: FALLBACK_HOST }, http: { host: FALLBACK_HOST } }),
);

/**
 * Replaces a listen host the config file saved and this machine can't bind (a typo, a changed VM
 * address) with loopback, for this run only, with a warning (returned, for the caller to log): the
 * bridge then starts, and its API can fix the file from this machine. The file isn't changed. A host
 * a flag or an environment variable sets is left as it is, and fails the start like any other
 * explicit setting.
 * See docs/implementation/decisions.md#a-saved-host-that-cannot-be-bound-falls-back-to-loopback.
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
  const warnings: string[] = [];
  let result = config;
  for (const field of LISTEN_HOST_FIELDS) {
    if (pinned.has(field) || !saved.has(field)) continue;
    const host = used.get(field);
    if (typeof host !== 'string') continue;
    const problem = await hostCheck.cannotListen(host);
    if (problem === undefined) continue;
    warnings.push(
      `The saved ${field} ${showSetting(host)} cannot be used (${problem}). Listening on ` +
        `${showSetting(FALLBACK_HOST)} for this run, so only this machine can reach it. If the ` +
        `address was only missing at the start, restart the bridge. The config file is ` +
        `unchanged: ${howToFix(field)}.`,
    );
    result = mergeConfig(result, settingsOf(FALLBACK, [field]));
  }
  return { config: result, warnings };
}
