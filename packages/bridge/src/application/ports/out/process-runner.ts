import type { ResolvedSettings } from '../../../domain/child-service.js';

export interface ProcessExit {
  /** `null` if a signal ended it, or it never started. */
  code: number | null;
  signal: string | null;
  /** Why it never started; missing for a process that ran. */
  failure?: string;
}

/**
 * What `kill` achieved: `ended`, the process has exited, and its tree was ended as far as the
 * platform allows. On Windows that is the tree under a process that is still running: the children
 * of one that ended on its own can't be found any more
 * (docs/implementation/decisions.md#child-process-trees-are-killed-by-the-bridge-not-the-os).
 * `gave-up`, the process still runs after the time `kill` gets.
 */
export type KillOutcome = 'ended' | 'gave-up';

export interface RunningProcess {
  /** `null` if it never started. */
  readonly pid: number | null;
  /** Resolves once it has ended. Never rejects. */
  readonly exited: Promise<ProcessExit>;
  /**
   * Ends it and the processes it started, also after it ended itself (see {@link KillOutcome}).
   * Never rejects. A process that could not be ended stays one the bridge ends on a forced exit.
   */
  kill(): Promise<KillOutcome>;
}

/** The program of one child service, as processes of the operating system. */
export interface ProcessRunner {
  /**
   * Gets the program ready (for example installs it) and resolves with what starts it, which
   * throws if it can't. `signal` aborts when the service is stopped meanwhile: this then ends
   * what it runs and settles, as stopping waits for it.
   */
  prepare(settings: ResolvedSettings, signal: AbortSignal): Promise<() => RunningProcess>;
  /** Whether something accepts connections on `port`, where the service listens. */
  portOpen(port: number): Promise<boolean>;
}
