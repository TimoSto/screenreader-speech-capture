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
import { serviceSettings, type ServiceName } from '../domain/child-service.js';
import type { Config } from '../domain/config/index.js';
import type { TestSeams } from './test-seams.js';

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
      settings: serviceSettings(name, config, CHILD_HOST),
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
