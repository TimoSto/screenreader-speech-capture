import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Logger } from '../../../application/ports/out/logger.js';
import type { RunCommand } from '../../../application/ports/out/run-command.js';
import type { Prepare, ServiceLaunch } from '../../../application/ports/out/service-launch.js';

/**
 * The `@playwright/mcp` the bridge depends on (docs/usage/playwright-mcp.md#mcp-version): its
 * pinned version and the path of its `cli.js`.
 */
export function bundledMcp(): { version: string; cli: string } {
  const manifest = createRequire(import.meta.url).resolve('@playwright/mcp/package.json');
  const { version } = JSON.parse(readFileSync(manifest, 'utf8')) as { version: string };
  return { version, cli: path.join(path.dirname(manifest), 'cli.js') };
}

/** The arguments of MCP's `cli.js` on `host` (the runner's) and `port`. */
export function mcpArgs(cli: string, host: string, port: number): string[] {
  return [cli, '--port', String(port), '--host', host, '--browser', 'chromium', '--isolated'];
}

interface PlaywrightMcpOptions {
  /** `[playwright-mcp]` log, with MCP's start banner already filtered (`mcpBanner`). */
  output: Logger;
  /** Runs the Chromium install; its output goes to `output`. */
  run: RunCommand;
}

/**
 * Playwright MCP in HTTP mode, the bundled version, as a child service. Each start first runs
 * `cli.js install-browser --no-shell chromium`, which installs the Chromium of MCP's own
 * Playwright and skips a build that is already there. It listens on loopback, and clients reach
 * it through the bridge, which sends a loopback `Host`: MCP's own host check (by default
 * loopback names only) stays on. `--isolated` gives each session a fresh profile in memory, and
 * `--browser chromium` uses that Chromium (headed by default).
 */
export function playwrightMcp(options: PlaywrightMcpOptions): ServiceLaunch {
  const { output } = options;
  const { version, cli } = bundledMcp();
  const prepare: Prepare = async ({ host, port }, signal) => {
    output.debug(`checking the Chromium of playwright mcp ${version}`);
    await options.run(process.execPath, [cli, 'install-browser', '--no-shell', 'chromium'], {
      signal,
    });
    return { command: process.execPath, args: mcpArgs(cli, host, port) };
  };
  return { prepare, defaultVersion: version };
}
