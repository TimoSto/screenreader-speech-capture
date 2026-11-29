// What `BridgeLifecycleService` asks of the other services at startup and shutdown
// (docs/usage/operations.md#startup, docs/usage/operations.md#shutdown). Adapters don't get these,
// so the HTTP API can't change the state.
import type { BridgeState } from '../ports/in/get-status.js';

/** Moves the bridge state reported by `GET /status`. */
export interface BridgeStateControl {
  setState(state: BridgeState): void;
}

/** Ends pending work for shutdown, so it answers before the connections close. */
export interface Shutdown {
  shutdown(): void;
}
