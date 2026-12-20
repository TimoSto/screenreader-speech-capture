import type { CallOptions } from '../../../domain/call-options.js';
import type {
  BrowserTarget,
  ElementBox,
  ExpectedTarget,
  FocusedWindow,
  InputResult,
  MouseButton,
  ScreenPoint,
} from '../../../domain/native-input.js';
import type { SpeechEntry } from '../../../domain/speech-entry.js';
import type { RecordOptions } from './speech-capture.js';

export interface ClickOptions extends CallOptions {
  /** Default `left`. */
  button?: MouseButton | undefined;
  /**
   * Let the bridge put a marker into the speech log before the input (API 1.34,
   * docs/usage/native-input.md#markers-in-the-speech-log). Default `true`.
   */
  mark?: boolean | undefined;
}

export interface PressKeysOptions extends CallOptions {
  /** As for a click: one marker for the whole call. Default `true`. */
  mark?: boolean | undefined;
  /**
   * Pause between the chords of a sequence in milliseconds, like the other times of the library.
   * Default: the bridge's (50). `NaN`, a negative number or `Infinity` rejects with `RangeError`.
   */
  delay?: number | undefined;
  /**
   * Only send a chord while a window of this browser the bridge started is in front (API 1.32,
   * docs/usage/native-input.md#requiring-a-target-window). Otherwise, and where the bridge can't
   * tell, the call rejects with `BridgeHttpError` `WRONG_WINDOW`; `details.sentChords` says how
   * many chords were sent before. `'any'`: no requirement, which is also the default, except in
   * the Playwright fixture.
   */
  expectedTarget?: ExpectedTarget | 'any' | undefined;
}

/**
 * The times of a recording the bridge makes. As for `record()`, `NaN` or a negative one rejects
 * with `RangeError`, and here `Infinity` does too: the bridge limits them.
 */
export interface InputRecordOptions extends RecordOptions {
  /**
   * Milliseconds without speech to wait for before the input, so speech still trailing from an
   * earlier step isn't recorded. Waits at most `timeout`, then sends the input anyway. Default 0.
   */
  settle?: number | undefined;
}

/** The speech an input caused, recorded on the bridge, and the window it went to. */
export interface InputRecording extends InputResult {
  /**
   * `silent`: speech came and then paused. `no-speech`: nothing was said within `firstWithin`.
   * Speech that doesn't pause is no recording: the call rejects with `SpeechTimeoutError`.
   */
  status: 'silent' | 'no-speech';
  /** Speech after the input, oldest first. Empty: nothing was said within `firstWithin`. */
  entries: SpeechEntry[];
  /** The texts of `entries` joined with a space, for assertions. Empty: nothing was said. */
  text: string;
  /**
   * Some of that speech is missing: dropped from the bridge's full buffer, or more than the
   * bridge sends in one answer (10000 entries).
   */
  truncated: boolean;
  /**
   * The `seq` of the newest entry right before the input, since API 1.34 the input's own marker
   * unless `mark` is `false`: the recording is the speech after it.
   */
  startSeq: number;
}

/** The click of `focusWindow`: where it landed, and the window that was in front before it. */
export interface WindowFocusClick extends InputResult {
  /** The middle of the window's title bar, in physical pixels. */
  point: ScreenPoint;
}

/** `focusWindow` with the speech the click caused, as `recordClick` records it. */
export interface WindowFocusRecording extends InputRecording {
  point: ScreenPoint;
}

/** The element `setFocus` clicks in the middle of, for example a Playwright `Locator`. */
export interface FocusTarget {
  boundingBox(): Promise<ElementBox | null>;
}

/**
 * What `setFocus` needs from a browser page. Structurally a Playwright `Page`, so a page can be
 * passed as it is, without the client depending on Playwright.
 */
export interface FocusablePage {
  evaluate(expression: string): Promise<unknown>;
  /**
   * Playwright's `page.bringToFront()`: after the bridge brought the window to the front, moves
   * the browser's keyboard focus from its toolbar (a blank tab focuses the address bar) into the
   * page (docs/usage/native-input.md#bringing-the-browser-to-the-front). Skipped if missing.
   */
  bringToFront?(): Promise<void>;
  /** Playwright's `page.reload()`, needed only for `setFocus(page, { reload: true })`. */
  reload?(): Promise<unknown>;
}

export interface SetFocusOptions extends CallOptions {
  /** Click this element's centre instead of the title bar. */
  target?: FocusTarget | undefined;
  /**
   * Where the bridge can't bring the window to the front: click the top-left corner of the page
   * content instead of the title bar, then reload the page, so the click leaves no trace in it
   * (the Playwright fixture's way). Needs a page with `reload()`; not together with `target`.
   */
  reload?: boolean | undefined;
}

/**
 * Native mouse and keyboard input on the VM through the bridge (docs/usage/native-input.md), for
 * what Playwright can't do: screen reader commands and making a window the foreground window.
 * Rejects with `BridgeHttpError` code `INPUT_DISABLED` when the bridge can't send input. A
 * `BridgeUnreachableError` with `inputMayHaveBeenSent`, or a `5xx`, may follow input that was
 * partly or fully sent: check before sending it again (docs/usage/client-api.md#input-requests).
 */
export interface NativeInput {
  /**
   * A native click at a screen point in physical pixels (`POST /api/v1/input/click`). Resolves
   * with the window that was in front before the click.
   */
  click(point: ScreenPoint, options?: ClickOptions): Promise<InputResult>;
  /**
   * Presses one chord (`'Insert+T'`) or a sequence (`['h', 'h']`) (`POST /api/v1/input/keys`).
   * Resolves with the window that was in front, so got the keys.
   */
  pressKeys(keys: string | readonly string[], options?: PressKeysOptions): Promise<InputResult>;
  /**
   * Clicks and records the speech the click causes, on the bridge
   * (docs/usage/native-input.md#capturing-the-speech-an-input-causes): like `record()`, it waits
   * up to `firstWithin` ms for the first speech, then until nothing was said for `quietFor` ms,
   * but the start is taken right before the click and silence is timed where the speech arrives.
   * Moves the speech cursor to the end of what it recorded, so a later wait can't match it.
   * Rejects with `SpeechTimeoutError` (with the speech so far) if speech goes on until
   * `timeout`; the click has happened and the cursor stays.
   */
  recordClick(
    point: ScreenPoint,
    options?: ClickOptions & InputRecordOptions,
  ): Promise<InputRecording>;
  /** `pressKeys` that records the speech the keys cause, like `recordClick`. */
  recordKeys(
    keys: string | readonly string[],
    options?: PressKeysOptions & InputRecordOptions,
  ): Promise<InputRecording>;
  /**
   * Makes the page's browser window the foreground window. Without `target`, the bridge brings
   * the window forward itself if it started the browser (a test browser of its Playwright
   * server); otherwise, and with `target`, a native click on the title bar or on `target`.
   * With `reload`, the click goes to the corner of the page content and the page is reloaded.
   */
  setFocus(page: FocusablePage, options?: SetFocusOptions): Promise<void>;
  /**
   * `setFocus` for a browser the client has no page of, for example Playwright MCP's: clicks the
   * middle of the title bar of the window whose geometry the page reported, the result of
   * evaluating `READ_GEOMETRY_SCRIPT` in it (`focus --script` prints it as a function). Rejects
   * with `FocusError` when `geometry` isn't such a result, before anything is sent.
   */
  focusWindow(geometry: unknown, options?: ClickOptions): Promise<WindowFocusClick>;
  /** `focusWindow` that records the speech the click causes, like `recordClick`. */
  recordFocusWindow(
    geometry: unknown,
    options?: ClickOptions & InputRecordOptions,
  ): Promise<WindowFocusRecording>;
  /**
   * Asks the bridge to bring the page's window to the front
   * (docs/usage/native-input.md#bringing-the-browser-to-the-front): puts a marker into
   * `document.title` for a moment, so the bridge finds this page's window among its Playwright
   * server's browsers. `null` when the bridge can't (a browser it didn't start, not on Windows),
   * so the caller can fall back to a click. Rejects with `BridgeHttpError` `FOCUS_FAILED` when
   * Windows refused.
   */
  bringToFront(page: FocusablePage, options?: CallOptions): Promise<FocusedWindow | null>;
  /**
   * Brings the front-most window of a browser the bridge started to the front: Playwright MCP's
   * (`mcp`) or the Playwright server's (`playwright`, which any client of the server shares).
   * Rejects with `BridgeHttpError` `NOT_FOUND` (that service isn't running, or has no browser
   * yet), `INPUT_DISABLED` or `FOCUS_FAILED`.
   */
  focusBrowser(target: BrowserTarget, options?: CallOptions): Promise<FocusedWindow>;
  /** @deprecated Playwright MCP is going away (#942). Use `focusBrowser`. */
  focusMcpBrowser(options?: CallOptions): Promise<FocusedWindow>;
}
