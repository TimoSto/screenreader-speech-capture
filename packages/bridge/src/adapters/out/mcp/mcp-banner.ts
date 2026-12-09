import { listeningLine } from '../../common/log/quiet-output.js';

/**
 * The start banner of `@playwright/mcp`: "Listening on <loopback URL>", then a client config
 * snippet that names the child's own loopback port, not the bridge's URL
 * (docs/usage/playwright-mcp.md), up to the line about the legacy SSE transport.
 */
export function mcpBanner(): (line: string) => boolean {
  let inBanner = false;
  return (line) => {
    if (listeningLine(line)) inBanner = true;
    if (!inBanner) return false;
    if (/legacy SSE/i.test(line)) inBanner = false;
    return true;
  };
}
