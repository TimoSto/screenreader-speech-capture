import { UI_LOGGER_KEY, type UiServerLog } from '@screenreader-speech-capture/shared';

function isServerLog(value: unknown): value is UiServerLog {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as UiServerLog).error === 'function' &&
    typeof (value as UiServerLog).warn === 'function'
  );
}

/** `pnpm dev:ui` has no bridge in its process: the Vite dev server's console stands in. */
const consoleLog: UiServerLog = {
  error: (message) => console.error(`[web-ui] ${message}`),
  warn: (message) => console.warn(`[web-ui] ${message}`),
};

/**
 * The bridge log the bridge puts on `globalThis` before it loads the UI, the console otherwise.
 * Read per call, so it doesn't matter whether this module loads before or after the bridge sets it.
 */
export function serverLog(): UiServerLog {
  const bridge = (globalThis as Record<symbol, unknown>)[UI_LOGGER_KEY];
  return isServerLog(bridge) ? bridge : consoleLog;
}
