import type { ConfigField } from '../../domain/config/index.js';
import type { ConfigStore } from '../ports/out/config-store.js';
import type { HostCheck } from '../ports/out/host-check.js';
import type { Logger } from '../ports/out/logger.js';
import { loadConfig } from './config-loader.js';
import { ConfigService } from './config-service.js';

interface SaveSettingsDeps {
  store: ConfigStore;
  logger: Logger;
  /** Settings an environment variable sets, with the variable: it wins over the saved value. */
  pinned: ReadonlyMap<ConfigField, string>;
  hostCheck: HostCheck;
}

/**
 * Saves `patch` to the config file without starting the bridge (`--save-config`), with the checks
 * of `PUT /api/v1/config`. Rejects with a `ConfigError` if the file can't be used as it is, with
 * `INVALID_REQUEST` naming an invalid setting, or with the error of writing the file.
 */
export async function saveSettings(
  patch: unknown,
  { store, logger, pinned, hostCheck }: SaveSettingsDeps,
): Promise<void> {
  const { config, warnings } = await loadConfig(store, undefined);
  for (const warning of warnings) logger.warn(warning);
  const service = new ConfigService({
    store,
    logger,
    active: config,
    pinned,
    hostCheck,
  });
  await service.update(patch);
}
