// What the bridge hands the web UI it hosts (docs/implementation/architecture.md#the-web-ui-a-sveltekit-bff).
// The bridge and the UI don't import each other; both import these names, so a rename can't turn
// one side off unnoticed.

/**
 * Where the bridge serves the UI: the SvelteKit `paths.base` of `packages/ui/vite.config.ts`, which
 * has to stay the same.
 */
export const UI_BASE_PATH = '/ui';

/** The environment variable the UI's BFF reads the bridge's address from. */
export const BRIDGE_API_URL_ENV = 'SR_BRIDGE_API_URL';

/**
 * The header that tells the UI its page is opened from the bridge's own machine, where the screen
 * reader would read the live log and feed it back (docs/usage/web-ui.md#accessibility-of-the-ui-itself).
 * The bridge sets (`1`) or removes it on every request, so a client can't send it.
 */
export const LOCAL_HEADER = 'x-sr-bridge-local';

/**
 * Where the UI's server code finds the bridge log: a `Symbol.for` key on `globalThis`. Its lines
 * get the `[web-ui]` prefix, go to the log file and never block on the console.
 */
export const UI_LOGGER_KEY = Symbol.for('screenreader-speech-capture.ui-logger');

/** What the UI's server code logs through: the bridge's `Logger`, as far as the UI uses it. */
export interface UiServerLog {
  error(message: string): void;
  warn(message: string): void;
}
