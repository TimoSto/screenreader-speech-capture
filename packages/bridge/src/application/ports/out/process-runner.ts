import type { ResolvedSettings } from '../../../domain/child-service.js';

/** How a process ended. */
export interface ProcessExit {
  /** `null` if a signal ended it, or it never started. */
  code: number | null;
  signal: string | null;
  /** Why it never started; missing for a process that ran. */
  failure?: string;
}

export interface RunningProcess {
  /** `null` if it never started. */
  readonly pid: number | null;
  /** Resolves once it has ended. Never rejects. */
  readonly exited: Promise<ProcessExit>;
  /** Ends it and every process it started, also after it ended itself. Never rejects. */
  kill(): Promise<void>;
}

/** The program of one child service, as processes of the operating system. */
export interface ProcessRunner {
  /**
   * Gets the program ready (for example installs it) and resolves with what starts it, which
   * throws if it can't. `signal` aborts when the service is stopped meanwhile.
   */
  prepare(settings: ResolvedSettings, signal: AbortSignal): Promise<() => RunningProcess>;
  /** Whether something accepts connections on `host:port`. */
  portOpen(host: string, port: number): Promise<boolean>;
}
