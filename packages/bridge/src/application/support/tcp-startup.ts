/**
 * Opens and closes speech capture on the TCP port
 * (docs/implementation/tcp-capture.md#listening-and-connections). What `BridgeLifecycleService` drives.
 */
export interface TcpStartup {
  /**
   * Listens on `tcp.port`, or on the port the person at the console chooses if that one can't be
   * used. Resolves with the bound port.
   */
  start(): Promise<number>;
  stop(): Promise<void>;
}
