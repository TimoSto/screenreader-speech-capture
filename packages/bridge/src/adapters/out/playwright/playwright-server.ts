import type { Logger } from '../../../application/ports/out/logger.js';
import type { RunCommand } from '../../../application/ports/out/run-command.js';
import type { Prepare, ServiceLaunch } from '../../../application/ports/out/service-launch.js';
import { ensurePlaywright } from './playwright-installer.js';

/**
 * Playwright version of the server when `playwright.version` is `null`. Clients need the same
 * version (docs/usage/playwright-mcp.md#playwright-server).
 */
export const DEFAULT_PLAYWRIGHT_VERSION = '1.65.1';

interface PlaywrightServerOptions {
  /** Where the Playwright versions are installed. */
  cacheRoot: string;
  /** `[playwright-server]` log, with the child's own "Listening on" line already filtered. */
  output: Logger;
  /** Runs the install steps; its output goes to `output`. */
  run: RunCommand;
}

/** The arguments of `playwright run-server` on `host` (the runner's) and `port`. */
export function runServerArgs(cli: string, host: string, port: number): string[] {
  return [cli, 'run-server', '--port', String(port), '--host', host];
}

/** `playwright run-server` in the configured version, as a child service. */
export function playwrightServer(options: PlaywrightServerOptions): ServiceLaunch {
  const { cacheRoot, output } = options;
  const prepare: Prepare = async ({ host, port, version }, signal) => {
    const cli = await ensurePlaywright({
      version,
      cacheRoot,
      run: options.run,
      logger: output,
      signal,
    });
    return { command: process.execPath, args: runServerArgs(cli, host, port) };
  };
  return { prepare, defaultVersion: DEFAULT_PLAYWRIGHT_VERSION };
}
