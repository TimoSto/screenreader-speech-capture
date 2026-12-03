/**
 * Driven port: a server the bridge opens at startup and closes at shutdown
 * (docs/usage/operations.md#startup, docs/usage/operations.md#shutdown).
 */
export interface Listener {
  /** Starts listening on the configured address. Resolves with the bound port. */
  start(): Promise<number>;
  stop(): Promise<void>;
}

/**
 * Driven port: a listener whose port is given at start. The TCP listener, whose port startup may
 * replace (docs/implementation/tcp-capture.md#listening-and-connections).
 */
export interface PortListener {
  /**
   * Starts listening on `port`. Resolves with the bound port. Rejects with a
   * `PortUnavailableError` if the port is in use or not allowed.
   */
  start(port: number): Promise<number>;
  stop(): Promise<void>;
}
