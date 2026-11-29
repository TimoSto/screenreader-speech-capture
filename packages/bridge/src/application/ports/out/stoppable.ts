/**
 * Driven port for the shutdown (docs/usage/operations.md#shutdown): something it stops, for
 * example a listener.
 */
export interface Stoppable {
  stop(): Promise<void>;
}
