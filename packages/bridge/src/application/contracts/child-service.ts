/**
 * Starting and stopping the supervised child service, as the configuration says
 * (docs/usage/operations.md#child-service-crashes): what `BridgeLifecycleService` drives.
 */
export interface ChildService {
  /** Starts it if enabled. Resolves once it has settled (`ProcessSupervisor.start`); never rejects. */
  start(): Promise<void>;
  /** Stops it and its process tree (shutdown). Rejects if it fails to stop. */
  stop(): Promise<void>;
}
