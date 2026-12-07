import type { Logger } from '../../../application/ports/out/logger.js';
import { childProcessRunner } from '../process/child-process-runner.js';
import type { Prepare, ServiceProgram } from '../process/types.js';
import { listeningLine, quietOutput } from '../process/quiet-output.js';
import { runCommand } from '../process/run-command.js';
import { ensurePlaywright } from './playwright-installer.js';

/**
 * Playwright version of the server when `playwright.version` is `null`. Clients need the same
 * version (docs/usage/playwright-mcp.md#playwright-server).
 */
export const DEFAULT_PLAYWRIGHT_VERSION = '1.65.1';

interface PlaywrightServerOptions {
  /** Where the Playwright versions are installed. */
  cacheRoot: string;
  /** `[playwright-server]` log. */
  output: Logger;
  /** Replaces the install and the `run-server` command (tests). */
  launch?: Prepare;
  /** Variables of the bridge's environment the service doesn't inherit. */
  hiddenEnv?: readonly string[];
}

/** The arguments of `playwright run-server` on `host` (the runner's) and `port`. */
export function runServerArgs(cli: string, host: string, port: number): string[] {
  return [cli, 'run-server', '--port', String(port), '--host', host];
}

/** `playwright run-server` in the configured version, as a child service. */
export function playwrightServer(options: PlaywrightServerOptions): ServiceProgram {
  const { cacheRoot } = options;
  const output = quietOutput(options.output, listeningLine);
  const prepare: Prepare = async ({ host, port, version }, signal) => {
    const cli = await ensurePlaywright({
      version,
      cacheRoot,
      run: runCommand(output, options.hiddenEnv),
      logger: output,
      signal,
    });
    return { command: process.execPath, args: runServerArgs(cli, host, port) };
  };
  return {
    runner: childProcessRunner({
      prepare: options.launch ?? prepare,
      output,
      hiddenEnv: options.hiddenEnv,
    }),
    defaultVersion: DEFAULT_PLAYWRIGHT_VERSION,
  };
}
