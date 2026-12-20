import { listeningLine } from '../../common/log/quiet-output.js';

/**
 * More than the banner has (about ten). It ends the banner when its last line doesn't come: the
 * child died in it, or a new version words it differently.
 */
const MAX_BANNER_LINES = 20;

/**
 * The start banner of `@playwright/mcp`: "Listening on <loopback URL>", then a client config
 * snippet that names the child's own loopback port, not the bridge's URL
 * (docs/usage/playwright-mcp.md), up to the line about the legacy SSE transport.
 */
export function mcpBanner(): (line: string) => boolean {
  let linesLeft = 0;
  return (line) => {
    if (listeningLine(line)) linesLeft = MAX_BANNER_LINES;
    if (linesLeft === 0) return false;
    linesLeft = /legacy SSE/i.test(line) ? 0 : linesLeft - 1;
    return true;
  };
}
