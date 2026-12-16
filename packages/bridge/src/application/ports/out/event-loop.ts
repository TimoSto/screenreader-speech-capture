/**
 * The one thread that everything in the bridge shares. Work that takes long gives it away now and
 * then, so that the rest can run (speech capture, other requests).
 */
export interface EventLoop {
  /**
   * Resolves once other work that is due has had its turn, I/O included. A promise that resolves
   * without a turn of the event loop isn't enough.
   */
  turn(): Promise<void>;
}
