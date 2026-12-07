/** The bridge's state, as `GET /api/v1/status` reports it (`bridge.state`). */
export type BridgeState = 'starting' | 'ready' | 'stopping';

/**
 * The bridge's state from `starting` over `ready` to `stopping`. `BridgeLifecycleService` moves
 * it on, the status reads it: both get this object, so neither needs the other.
 */
export class LifecycleState {
  #state: BridgeState = 'starting';

  current(): BridgeState {
    return this.#state;
  }

  /** Startup is complete. Ignored once the bridge is stopping: a shutdown is never undone. */
  ready(): void {
    if (this.#state === 'starting') this.#state = 'ready';
  }

  stopping(): void {
    this.#state = 'stopping';
  }
}
