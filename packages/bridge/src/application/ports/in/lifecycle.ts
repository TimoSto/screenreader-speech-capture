import type { BoundPorts } from '../../../domain/lifecycle-state.js';

/**
 * Startup and shutdown of the bridge (docs/usage/operations.md#startup,
 * docs/usage/operations.md#shutdown). Only the composition root drives it; no adapter gets it, so
 * the HTTP API can't start or stop the bridge.
 */
export interface BridgeLifecycle {
  /**
   * Starts the TCP listener, then the HTTP server, then the child service in the background, so
   * the API is usable during an install. Resolves once both listen; if one can't, rejects with
   * its error and leaves neither listening. The state becomes `ready` once the service is running,
   * has failed, keeps failing to install or is disabled.
   */
  start(): Promise<BoundPorts>;
  /**
   * Sets the state to `stopping`, lets pending waits answer, then stops each part in order, even if
   * an earlier one failed. Calling it again returns the same shutdown.
   */
  stop(reason?: string): Promise<void>;
}
