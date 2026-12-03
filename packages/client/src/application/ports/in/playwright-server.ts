/** The bridge's Playwright server (docs/usage/playwright-mcp.md). */
export interface PlaywrightServer {
  /** WebSocket URL of the bridge's Playwright server, for `browserType.connect()`. */
  playwrightEndpoint(): Promise<string>;
}
