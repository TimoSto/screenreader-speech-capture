import {
  DEFAULT_CONFIG,
  configFields,
  type Config,
  type ConfigField,
  type ConfigPatch,
} from '../../domain/config/index.js';
import type { HostCheck } from '../ports/out/host-check.js';
import type { Logger } from '../ports/out/logger.js';

interface HostFallbackDeps {
  hostCheck: HostCheck;
  logger: Logger;
}

/**
 * Replaces a listen host the config file saved and this machine can't bind (a typo, a changed VM
 * address) with its default, for this run only, with a warning: the bridge then starts, and its
 * API can fix the file. The file isn't changed. A host a flag or an environment variable sets is
 * left as it is, and fails the start like any other explicit setting.
 * See docs/implementation/decisions.md#a-saved-host-that-cannot-be-bound-falls-back-to-its-default.
 */
export async function fallBackFromUnusableHosts(
  config: Config,
  file: ConfigPatch,
  pinned: ReadonlyMap<ConfigField, string>,
  { hostCheck, logger }: HostFallbackDeps,
): Promise<Config> {
  const saved = configFields(file);
  let result = config;
  for (const field of ['tcp.host', 'http.host'] as const) {
    if (pinned.has(field) || !saved.has(field)) continue;
    const section = field === 'tcp.host' ? 'tcp' : 'http';
    const host = config[section].host;
    const problem = await hostCheck.cannotListen(host);
    if (problem === undefined) continue;
    const fallback = DEFAULT_CONFIG[section].host;
    logger.warn(
      `The saved ${field} "${host}" cannot be used (${problem}). Using the default "${fallback}" ` +
        `for this run. The config file is unchanged: correct ${field} there, or with ` +
        '`PUT /api/v1/config` or `--save-config`.',
    );
    result = { ...result, [section]: { ...result[section], host: fallback } };
  }
  return result;
}
