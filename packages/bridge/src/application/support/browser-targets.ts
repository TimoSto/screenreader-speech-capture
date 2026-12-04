import type { ServiceName } from '../../domain/child-service.js';
import type { FocusTarget } from '../../domain/native-input.js';

/** The service whose process tree holds a target's browser windows, and its name in messages. */
export const BROWSER_TARGETS: Readonly<
  Record<FocusTarget, { service: ServiceName; name: string }>
> = {
  mcp: { service: 'mcp', name: 'Playwright MCP' },
  playwright: { service: 'playwright', name: 'the Playwright server' },
};
