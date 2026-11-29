/**
 * Startup and shutdown of the bridge (docs/usage/operations.md#startup,
 * docs/usage/operations.md#shutdown). Only the composition root drives it; no adapter gets it, so
 * the HTTP API can't start or stop the bridge.
 */
export interface BridgeLifecycle {
  /**
   * Starts the child services in the background, so the API is usable during an install. The
   * state becomes `ready` once each enabled service is running or has failed.
   */
  start(): void;
  /**
   * `stopping`, then pending waits answer, then each part stops in order, even if one before it
   * failed. Calling it again returns the same shutdown.
   */
  stop(reason?: string): Promise<void>;
}
