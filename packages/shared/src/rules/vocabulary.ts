// The values a setting or a request field can take, where code needs them as a list.

/** `log.level`, from the least to the most detail. */
export const LOG_LEVELS = ['error', 'warn', 'info', 'debug'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/** The buttons of a native click. */
export const MOUSE_BUTTONS = ['left', 'right', 'middle'] as const;

/** Whose browser a focus or a key press means. */
export const FOCUS_TARGETS = ['mcp', 'playwright'] as const;

/** How a marker is shown: `error` marks a failure (a failed test). Speech is always `info`. */
export const MARKER_LEVELS = ['info', 'error'] as const;
export type MarkerLevel = (typeof MARKER_LEVELS)[number];
