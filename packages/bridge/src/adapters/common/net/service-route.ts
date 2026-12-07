/**
 * Where a child service is reached on the bridge's HTTP port: the proxy serves it there, and the
 * ready summary names it.
 */
export interface ServiceRoute {
  /** The path on the bridge, for example `/playwright`. Matched exactly; the query is kept. */
  readonly path: string;
  /** `ws`: clients connect with a WebSocket (the Playwright server); `http`: plain requests. */
  readonly scheme: 'ws' | 'http';
}
