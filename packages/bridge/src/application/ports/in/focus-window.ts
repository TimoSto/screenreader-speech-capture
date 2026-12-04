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
 * (docs/usage/native-input.md#bringing-the-browser-to-the-front). Rejects with `INVALID_REQUEST`
 * for a bad request, `NOT_FOUND` when there is no such window, `INPUT_DISABLED` where windows
 * can't be managed, and `FOCUS_FAILED` when Windows refused. A focus that worked puts a marker
 * into the speech log (docs/usage/native-input.md#markers-in-the-speech-log).
 */
export interface FocusWindow {
  focus(request: FocusRequest): Promise<FocusedWindow>;
}
