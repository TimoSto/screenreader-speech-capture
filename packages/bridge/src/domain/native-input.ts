// What native input and window focus talk about (docs/usage/native-input.md). Both the driving
// and the driven ports use these.
import type { FOCUS_TARGETS, MOUSE_BUTTONS } from '@screenreader-speech-capture/shared/rules';

export type MouseButton = (typeof MOUSE_BUTTONS)[number];

/** Whose browser: Playwright MCP's, or one the Playwright server launched for a test. */
export type FocusTarget = (typeof FOCUS_TARGETS)[number];

/** The foreground window: the one native input goes to. */
export interface ForegroundWindow {
  /** The process that owns it. */
  readonly pid: number;
  /** Empty for a window without a title. */
  readonly title: string;
}
