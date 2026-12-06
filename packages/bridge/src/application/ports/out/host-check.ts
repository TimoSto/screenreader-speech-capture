/** Checks a host before it is saved as a listen address. */
export interface HostCheck {
  /**
   * Whether this machine can listen on `host`. Resolves with what is wrong (for example
   * `Cannot listen on 203.0.113.9:0: listen EADDRNOTAVAIL`), or `undefined` if it can.
   */
  cannotListen(host: string): Promise<string | undefined>;
}
