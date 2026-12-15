/**
 * The cookie with the sessions pane's collapsed choice. A cookie, so the server's HTML already has
 * the pane as it stays.
 */
export const SESSIONS_PANE_COOKIE = 'sr-sessions-collapsed';

/** Where the sessions pane's collapsed choice is kept; the Monitor's load reads it. */
export interface SessionsPaneStorage {
  write(collapsed: boolean): void;
}

/** Parses the saved text; anything but `'1'` is the default, expanded. */
export function parseCollapsed(raw: string | undefined): boolean {
  return raw === '1';
}

export function serializeCollapsed(collapsed: boolean): string {
  return collapsed ? '1' : '0';
}
