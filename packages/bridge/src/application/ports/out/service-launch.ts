/**
 * Driven port vocabulary: what a program that runs as a child service tells the process runner
 * (docs/usage/playwright-mcp.md). The Playwright and MCP adapters produce it; the runner consumes it.
 */
import type { ResolvedSettings } from '../../../domain/child-service.js';

/** A program to run, without a shell. */
export interface Command {
  readonly command: string;
  readonly args: readonly string[];
}

/**
 * What a program gets to build its command: the settings, and the host to listen on, which the
 * runner chooses and probes (`childProcessRunner`), so a program can't listen anywhere else.
 */
export interface ListenSettings extends ResolvedSettings {
  readonly host: string;
}

/**
 * Gets the service ready to run (for example installs it) and returns its command, which must
 * listen on `settings.host`. A rejection counts as a crash. `signal` aborts when the service is
 * stopped meanwhile.
 */
export type Prepare = (settings: ListenSettings, signal: AbortSignal) => Promise<Command>;

/**
 * What an adapter hands over for a child service: how to get it ready and run, and the version
 * when the config names none. The composition root builds the `ProcessRunner` around `prepare`.
 */
export interface ServiceLaunch {
  readonly prepare: Prepare;
  readonly defaultVersion: string;
}
