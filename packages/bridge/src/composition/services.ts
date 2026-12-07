import { CHILD_HOST } from '../adapters/common/net/child-host.js';
import { UI_ENV_NAMES } from '../adapters/in/http/ui-mount.js';
import type { BridgeLog } from '../adapters/out/log/bridge-log.js';
import { playwrightMcp } from '../adapters/out/mcp/playwright-mcp.js';
import { defaultPlaywrightDir } from '../adapters/out/platform/paths.js';
import { playwrightServer } from '../adapters/out/playwright/playwright-server.js';
import type { ServiceProgram } from '../adapters/out/process/types.js';
import type { Clock } from '../application/ports/out/clock.js';
import { SupervisedService } from '../application/services/supervised-service.js';
import type { ProcessSupervisor } from '../application/contracts/process-supervisor.js';
import {
  serviceSettings,
  type ServiceName,
  type ServiceSettings,
} from '../domain/child-service.js';
import type { Config } from '../domain/config/index.js';
import type { TestSeams } from './test-seams.js';

/**
 * A supervisor's settings: port and version from the config, and always loopback, whatever
 * interface the HTTP API listens on. Clients reach the services only through the bridge
 * (docs/implementation/decisions.md#the-bridge-is-the-single-way-in).
 */
export function supervisorSettings(name: ServiceName, config: Config): ServiceSettings {
  return { host: CHILD_HOST, ...serviceSettings(name, config) };
}

type ServiceOptions = Pick<TestSeams, 'playwrightDir' | 'playwrightLaunch' | 'mcpLaunch'>;

/** One supervisor per child service, not started yet (`ChildServicesService` runs them). */
export function createSupervisors(
  config: Config,
  options: ServiceOptions,
  log: BridgeLog,
  clock: Clock,
): Readonly<Record<ServiceName, ProcessSupervisor>> {
  const logger = log.for('bridge');
  const supervise = (name: ServiceName, program: ServiceProgram) =>
    new SupervisedService({
      name,
      settings: supervisorSettings(name, config),
      ...program,
      clock,
      logger,
    });
  const playwright = playwrightServer({
    cacheRoot: options.playwrightDir ?? defaultPlaywrightDir(),
    output: log.for('playwright-server'),
    hiddenEnv: UI_ENV_NAMES,
    ...(options.playwrightLaunch ? { launch: options.playwrightLaunch } : {}),
  });
  const mcp = playwrightMcp({
    output: log.for('playwright-mcp'),
    hiddenEnv: UI_ENV_NAMES,
    ...(options.mcpLaunch ? { launch: options.mcpLaunch } : {}),
  });
  return { playwright: supervise('playwright', playwright), mcp: supervise('mcp', mcp) };
}
