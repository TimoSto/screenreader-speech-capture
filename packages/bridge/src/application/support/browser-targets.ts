import { SERVICE_TITLES, type ServiceName } from '../../domain/child-service.js';
import { invalidField } from '../../domain/errors.js';
import type { FocusTarget } from '../../domain/native-input.js';

/** The service whose process tree holds a target's browser windows, and its name in messages. */
export interface BrowserTarget {
  readonly service: ServiceName;
  readonly name: string;
}

export const BROWSER_TARGETS: Readonly<Record<FocusTarget, BrowserTarget>> = {
  mcp: { service: 'mcp', name: SERVICE_TITLES.mcp },
  playwright: { service: 'playwright', name: `the ${SERVICE_TITLES.playwright}` },
};

/** The browser a request names in `field`; `INVALID_REQUEST` for any other value. */
export function parseTarget(field: string, value: string): BrowserTarget {
  if (!Object.hasOwn(BROWSER_TARGETS, value))
    throw invalidField(field, 'must be mcp or playwright');
  return BROWSER_TARGETS[value as FocusTarget];
}
