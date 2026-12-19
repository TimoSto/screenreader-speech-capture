/**
 * Starting and stopping the supervised child services, as the configuration says
 * (docs/usage/operations.md#child-service-crashes): what `BridgeLifecycleService` drives.
 */
export interface ChildServices {
  /** Starts the enabled ones. Resolves once each has settled (`ProcessSupervisor.start`); never rejects. */
  startEnabled(): Promise<void>;
  /** Stops all of them and their process trees (shutdown). Rejects if one fails to stop. */
  stopAll(): Promise<void>;
}
