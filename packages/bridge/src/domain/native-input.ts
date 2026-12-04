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

/** Whether the window belongs to the process tree of a target's browser. */
export function isWindowOfTarget(window: { pid: number }, tree: ReadonlySet<number>): boolean {
  return tree.has(window.pid);
}

/**
 * The window to bring to the front: the first of `windows` (front to back) that belongs to the
 * target's process tree and has a title, with `title` one that contains it.
 */
export function findTargetWindow<W extends { pid: number; title: string }>(
  windows: readonly W[],
  tree: ReadonlySet<number>,
  title?: string,
): W | undefined {
  return windows.find(
    (window) =>
      isWindowOfTarget(window, tree) &&
      window.title !== '' &&
      (title === undefined || window.title.includes(title)),
  );
}
