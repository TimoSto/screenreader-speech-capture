import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Logger } from '../../../application/ports/out/logger.js';
import { CHILD_HOST } from '../../common/net/child-host.js';
import { childProcessRunner } from '../process/child-process-runner.js';
import type { Prepare, ServiceProgram } from '../process/types.js';
import { mcpBanner, quietOutput } from '../process/quiet-output.js';
import { runCommand } from '../process/run-command.js';

/**
 * The `@playwright/mcp` the bridge depends on (docs/usage/playwright-mcp.md#mcp-version): its
 * pinned version and the path of its `cli.js`.
 */
export function bundledMcp(): { version: string; cli: string } {
  const manifest = createRequire(import.meta.url).resolve('@playwright/mcp/package.json');
  const { version } = JSON.parse(readFileSync(manifest, 'utf8')) as { version: string };
  return { version, cli: path.join(path.dirname(manifest), 'cli.js') };
}

/**
 * The arguments of MCP's `cli.js`: on loopback only, whatever interface the HTTP API listens on
 * (docs/implementation/decisions.md#the-bridge-is-the-single-way-in).
 */
export function mcpArgs(cli: string, port: number): string[] {
  return [cli, '--port', String(port), '--host', CHILD_HOST, '--browser', 'chromium', '--isolated'];
}

interface PlaywrightMcpOptions {
  /** `[playwright-mcp]` log. */
  output: Logger;
  /** Replaces the Chromium install and the MCP command (tests). */
  launch?: Prepare;
  /** Variables of the bridge's environment the service doesn't inherit. */
  hiddenEnv?: readonly string[];
}

/**
 * Playwright MCP in HTTP mode, the bundled version, as a child service. Each start first runs
 * `cli.js install-browser --no-shell chromium`, which installs the Chromium of MCP's own
 * Playwright and skips a build that is already there. It listens on loopback, and clients reach
 * it through the bridge, which sends a loopback `Host`: MCP's own host check (by default
 * loopback names only) stays on. `--isolated` gives each session a fresh profile in memory, and
 * `--browser chromium` uses that Chromium (headed by default).
 */
export function playwrightMcp(options: PlaywrightMcpOptions): ServiceProgram {
  const output = quietOutput(options.output, mcpBanner());
  const { version, cli } = bundledMcp();
  const prepare: Prepare = async ({ port }, signal) => {
    output.debug(`checking the Chromium of playwright mcp ${version}`);
    await runCommand(output, options.hiddenEnv)(
      process.execPath,
      [cli, 'install-browser', '--no-shell', 'chromium'],
      {
        signal,
      },
    );
    return { command: process.execPath, args: mcpArgs(cli, port) };
  };
  return {
    runner: childProcessRunner({
      prepare: options.launch ?? prepare,
      output,
      hiddenEnv: options.hiddenEnv,
    }),
    defaultVersion: version,
  };
}
