/** The ports the listeners are bound to (they differ from a configured port 0). */
export interface BoundPorts {
  readonly tcp: number;
  readonly http: number;
}

/** The web UI on the HTTP port: `off` without a build of it, `failed` if it didn't load. */
export type WebUiState = 'off' | 'running' | 'failed';

/** The bridge's state, which the status reports. */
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

  /**
   * Startup is complete. Ignored once the bridge is stopping: a shutdown is never undone.
   * Returns whether the bridge became ready.
   */
  markReady(): boolean {
    if (this.#state !== 'starting') return false;
    this.#state = 'ready';
    return true;
  }

  beginStopping(): void {
    this.#state = 'stopping';
  }
}
