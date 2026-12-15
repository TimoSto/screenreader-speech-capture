import { UI_ENV_NAMES } from '@screenreader-speech-capture/shared';
import type { BridgeLog } from '../adapters/out/log/bridge-log.js';
import { playwrightMcp } from '../adapters/out/mcp/playwright-mcp.js';
import { defaultPlaywrightDir } from '../adapters/out/platform/paths.js';
import { playwrightServer } from '../adapters/out/playwright/playwright-server.js';
import { listeningLine, quietOutput } from '../adapters/common/log/quiet-output.js';
import { mcpBanner } from '../adapters/out/mcp/mcp-banner.js';
import { childProcessRunner } from '../adapters/out/process/child-process-runner.js';
import type { ProcessTrees } from '../adapters/out/process/process-tree.js';
import { runCommand } from '../adapters/out/process/run-command.js';
import type { Logger } from '../application/ports/out/logger.js';
import type { ProcessRunner } from '../application/ports/out/process-runner.js';
import type { Prepare, ServiceLaunch } from '../adapters/common/process/service-launch.js';
import type { Clock } from '../application/ports/out/clock.js';
import { SupervisedService } from '../application/services/supervised-service.js';
import type { ProcessSupervisor } from '../application/contracts/process-supervisor.js';
import { serviceSettings, type ServiceName } from '../domain/child-service.js';
import type { Config } from '../domain/config/index.js';
import type { Replacements, RuntimeOptions } from './options.js';

/** One supervisor per child service, not started yet (`ChildServicesService` runs them). */
export function createSupervisors(
  config: Config,
  runtime: Pick<RuntimeOptions, 'playwrightDir'>,
  replacements: Pick<Replacements, 'playwrightLaunch' | 'mcpLaunch'>,
  log: BridgeLog,
  clock: Clock,
  trees: ProcessTrees,
): Readonly<Record<ServiceName, ProcessSupervisor>> {
  const logger = log.for('bridge');
  const supervise = (
    name: ServiceName,
    program: ServiceLaunch,
    output: Logger,
    launch?: Prepare,
  ) => {
    const runner: ProcessRunner = childProcessRunner({
      prepare: launch ?? program.prepare,
      output,
      hiddenEnv: UI_ENV_NAMES,
      trees,
    });
    return new SupervisedService({
      name,
      settings: serviceSettings(name, config),
      runner,
      defaultVersion: program.defaultVersion,
      clock,
      logger,
    });
  };
  // Each child's own start lines are noise for the bridge log: filtered once, here, for both its
  // install steps and its running process.
  const serverOutput = quietOutput(log.for('playwright-server'), listeningLine);
  const mcpOutput = quietOutput(log.for('playwright-mcp'), mcpBanner());
  const playwright = playwrightServer({
    cacheRoot: runtime.playwrightDir ?? defaultPlaywrightDir(),
    output: serverOutput,
    run: runCommand(serverOutput, trees, UI_ENV_NAMES),
  });
  const mcp = playwrightMcp({ output: mcpOutput, run: runCommand(mcpOutput, trees, UI_ENV_NAMES) });
  return {
    playwright: supervise('playwright', playwright, serverOutput, replacements.playwrightLaunch),
    mcp: supervise('mcp', mcp, mcpOutput, replacements.mcpLaunch),
  };
}
