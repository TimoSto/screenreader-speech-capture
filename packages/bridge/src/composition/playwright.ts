import { UI_ENV_NAMES } from '@screenreader-speech-capture/shared';
import type { BridgeLog } from '../adapters/out/log/bridge-log.js';
import { defaultPlaywrightDir } from '../adapters/out/platform/paths.js';
import { playwrightServer } from '../adapters/out/playwright/playwright-server.js';
import { listeningLine, quietOutput } from '../adapters/common/log/quiet-output.js';
import { childProcessRunner } from '../adapters/out/process/child-process-runner.js';
import type { ProcessTrees } from '../adapters/out/process/process-tree.js';
import { runCommand } from '../adapters/out/process/run-command.js';
import type { ProcessRunner } from '../application/ports/out/process-runner.js';
import type { Clock } from '../application/ports/out/clock.js';
import { SupervisedService } from '../application/services/supervised-service.js';
import type { ProcessSupervisor } from '../application/contracts/process-supervisor.js';
import { serviceSettings } from '../domain/child-service.js';
import type { Config } from '../domain/config/index.js';
import type { Replacements, RuntimeOptions } from './options.js';

/** The Playwright server's supervisor, not started yet (`PlaywrightService` runs it). */
export function createPlaywrightSupervisor(
  config: Config,
  runtime: Pick<RuntimeOptions, 'playwrightDir'>,
  replacements: Pick<Replacements, 'playwrightLaunch'>,
  log: BridgeLog,
  clock: Clock,
  trees: ProcessTrees,
): ProcessSupervisor {
  // The server's own start lines are noise for the bridge log: filtered once, here, for both its
  // install steps and its running process.
  const serverOutput = quietOutput(log.for('playwright-server'), listeningLine);
  const playwright = playwrightServer({
    cacheRoot: runtime.playwrightDir ?? defaultPlaywrightDir(),
    output: serverOutput,
    run: runCommand(serverOutput, trees, UI_ENV_NAMES),
  });
  const runner: ProcessRunner = childProcessRunner({
    prepare: replacements.playwrightLaunch ?? playwright.prepare,
    output: serverOutput,
    hiddenEnv: UI_ENV_NAMES,
    trees,
  });
  return new SupervisedService({
    name: 'playwright',
    settings: serviceSettings(config),
    runner,
    defaultVersion: playwright.defaultVersion,
    clock,
    logger: log.for('bridge'),
  });
}
