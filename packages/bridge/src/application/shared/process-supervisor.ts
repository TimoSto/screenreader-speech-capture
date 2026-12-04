import type { ServiceStatus } from '../../domain/child-service.js';

/**
 * The contract between services for child services (`SupervisedService` implements it).
 * One supervised child service (docs/usage/operations.md#child-service-crashes): installs it if
 * needed, runs it, restarts it after crashes and kills its whole process tree on stop.
 */
export interface ProcessSupervisor {
  /**
   * Starts the service (no-op while it is starting or running). Resolves once it is `running`,
   * or `failed` after too many crashes in a row. Never rejects.
   */
  start(): Promise<void>;
  /** Stops it and its child processes. Resolves when they have exited. */
  stop(): Promise<void>;
  status(): ServiceStatus;
  /**
   * The process id of the service while it is `running` (the root of its process tree, for
   * example to find the windows of the browsers it started), otherwise `null`.
   */
  pid(): number | null;
}
