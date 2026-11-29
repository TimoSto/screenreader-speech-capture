/**
 * Driven port: a server the bridge opens at startup and closes at shutdown
 * (docs/usage/operations.md#startup, docs/usage/operations.md#shutdown).
 */
export interface Listener {
  /** Starts listening on the configured address. Resolves with the bound port. */
  start(): Promise<number>;
  stop(): Promise<void>;
}
