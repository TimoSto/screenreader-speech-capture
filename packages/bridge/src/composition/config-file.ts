import { FsConfigStore } from '../adapters/out/fs-config/fs-config-store.js';
import { ListenHostCheck } from '../adapters/out/net/listen-host-check.js';
import { defaultConfigFile } from '../adapters/out/platform/paths.js';
import type { PrepareConfig } from '../application/ports/in/prepare-config.js';
import type { ConfigStore } from '../application/ports/out/config-store.js';
import { ConfigBootstrapService } from '../application/services/config-bootstrap-service.js';
import { howToFixHost } from './startup-hints.js';

/** The config file's store (`configFile`, or the default location) and the service that loads it. */
export function openConfig(
  configFile: string | undefined,
  replacement?: ConfigStore,
): { store: ConfigStore; hostCheck: ListenHostCheck; bootstrap: PrepareConfig } {
  const store = replacement ?? new FsConfigStore(configFile ?? defaultConfigFile());
  const hostCheck = new ListenHostCheck();
  return {
    store,
    hostCheck,
    bootstrap: new ConfigBootstrapService({ store, hostCheck, howToFixHost }),
  };
}
