import type { FocusTarget } from '../../../domain/native-input.js';

export interface FocusRequest {
  target: FocusTarget;
  /** Only a window whose title contains this text (a marker put into `document.title`). */
  title?: string | undefined;
  /** Nobody waits for the answer any more: no window is brought to the front. */
  signal?: AbortSignal | undefined;
}

/** The window that is now in front. */
export interface FocusedWindow {
  title: string;
  pid: number;
}

/**
 * Brings a browser window the bridge started to the front
 * (docs/usage/native-input.md#bringing-the-browser-to-the-front). Rejects with `invalid`
 * for a bad request, `not-found` when there is no such window, `input-disabled` where windows
 * can't be managed, and `focus-failed` when Windows refused. A focus that worked puts a marker
 * into the speech log (docs/usage/native-input.md#markers-in-the-speech-log).
 */
export interface FocusWindow {
  focus(request: FocusRequest): Promise<FocusedWindow>;
}
