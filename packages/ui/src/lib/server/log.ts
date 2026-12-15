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

/** The Monitor reads every few seconds, so a failure that lasts would fill the log. */
const REPEAT_MS = 60_000;

/** When each message was logged last. There are few: a kind of failure per bridge endpoint. */
const lastWarned = new Map<string, number>();

/** Warns in the bridge log, at most once a minute for the same message. */
export function warnSparingly(message: string): void {
  const now = Date.now();
  if (now - (lastWarned.get(message) ?? -Infinity) < REPEAT_MS) return;
  lastWarned.set(message, now);
  serverLog().warn(message);
}
