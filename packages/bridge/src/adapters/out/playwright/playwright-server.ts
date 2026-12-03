import type { Logger } from '../../../application/ports/out/logger.js';
import type { ServiceSettings } from '../../../application/ports/out/process-supervisor.js';
import type { RestartPolicy } from '../../../domain/child-service.js';
import { ChildProcessSupervisor } from '../process/child-process-supervisor.js';
import type { Prepare } from '../process/types.js';
import { listeningLine, quietOutput } from '../process/quiet-output.js';
import { runCommand } from '../process/run-command.js';
import { ensurePlaywright } from './playwright-installer.js';

/**
 * Playwright version of the server when `playwright.version` is `null`. Clients need the same
 * version (docs/usage/playwright-mcp.md#playwright-server).
 */
export const DEFAULT_PLAYWRIGHT_VERSION = '1.65.1';

interface PlaywrightServerOptions {
  settings: ServiceSettings;
  /** Where the Playwright versions are installed. */
  cacheRoot: string;
  /** `[bridge]` log. */
  logger: Logger;
  /** `[playwright-server]` log. */
  output: Logger;
  /** Replaces the install and the `run-server` command (tests). */
  launch?: Prepare;
  policy?: RestartPolicy;
  /** Variables of the bridge's environment the service doesn't inherit. */
  hiddenEnv?: readonly string[];
}

/** Supervisor for `playwright run-server` in the configured version. */
export function playwrightServer(options: PlaywrightServerOptions): ChildProcessSupervisor {
  const { cacheRoot } = options;
  const output = quietOutput(options.output, listeningLine);
  const prepare: Prepare = async ({ host, port, version }, signal) => {
    const cli = await ensurePlaywright({
      version,
      cacheRoot,
      run: runCommand(output),
      logger: output,
      signal,
    });
    return {
      command: process.execPath,
      args: [cli, 'run-server', '--port', String(port), '--host', host],
    };
  };
  return new ChildProcessSupervisor({
    name: 'playwright',
    settings: options.settings,
    defaultVersion: DEFAULT_PLAYWRIGHT_VERSION,
    prepare: options.launch ?? prepare,
    logger: options.logger,
    output,
    ...(options.policy ? { policy: options.policy } : {}),
    ...(options.hiddenEnv ? { hiddenEnv: options.hiddenEnv } : {}),
  });
}
