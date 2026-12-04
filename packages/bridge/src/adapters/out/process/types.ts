import type { ProcessRunner } from '../../../application/ports/out/process-runner.js';
import type { ResolvedSettings } from '../../../domain/child-service.js';

/** A program to run, without a shell. */
export interface Command {
  readonly command: string;
  readonly args: readonly string[];
}

/**
 * Gets the service ready to run (for example installs it) and returns its command. A rejection
 * counts as a crash. `signal` aborts when the service is stopped meanwhile.
 */
export type Prepare = (settings: ResolvedSettings, signal: AbortSignal) => Promise<Command>;

/** What a child service runs: its processes, and the version when the config names none. */
export interface ServiceProgram {
  readonly runner: ProcessRunner;
  readonly defaultVersion: string;
}
