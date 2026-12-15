import {
  serializeCollapsed,
  SESSIONS_PANE_COOKIE,
  type SessionsPaneStorage,
} from '#lib/core/sessions-pane.js';

const YEAR_S = 365 * 24 * 60 * 60;

/** Keeps the sessions pane's collapsed choice in a cookie for the UI's pages (`path`: the base path). */
export class BrowserSessionsPaneStorage implements SessionsPaneStorage {
  readonly #path: string;

  constructor(path: string) {
    this.#path = path;
  }

  /** Where cookies are blocked this does nothing, and the choice still applies until a reload. */
  write(collapsed: boolean): void {
    document.cookie = `${SESSIONS_PANE_COOKIE}=${serializeCollapsed(collapsed)}; path=${this.#path}; max-age=${YEAR_S}; samesite=lax`;
  }
}
