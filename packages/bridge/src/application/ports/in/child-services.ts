import type { Reachability, ServiceName } from '../../../domain/child-service.js';

/**
 * Starting and stopping the supervised child services, as the configuration says
 * (docs/usage/operations.md#child-service-crashes). Driven by `BridgeLifecycle`.
 */
export interface ChildServices {
  /** Starts the enabled ones. Resolves once each is running or has failed; never rejects. */
  startEnabled(): Promise<void>;
  /** Stops all of them and their process trees (shutdown). Rejects if one fails to stop. */
  stopAll(): Promise<void>;
}

/** Where the child services are reached: what the HTTP proxy asks for its targets. */
export interface ServiceReachability {
  /** Where a request to the service goes: its port while it runs, otherwise why not. */
  reachability(name: ServiceName): Reachability;
}
