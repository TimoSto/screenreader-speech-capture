import { CAPTURE_DEFAULTS } from '../../domain/capture-defaults.js';
import {
  type BrowserTarget,
  clickPoint,
  contentCornerPoint,
  focusMarker,
  type FocusedWindow,
  type InputResult,
  markTitleScript,
  parseReplacedTitle,
  parseWindowGeometry,
  READ_GEOMETRY_SCRIPT,
  restoreTitleScript,
  type ScreenPoint,
} from '../../domain/native-input.js';
import type { CallOptions } from '../../domain/call-options.js';
import { finiteDuration } from '../../domain/duration.js';
import {
  BridgeHttpError,
  FocusError,
  silenceFailure,
  SpeechTimeoutError,
  type BridgeErrorKind,
} from '../../domain/errors.js';
import type { SpeechCursor } from '../../domain/speech-cursor.js';
import { spokenIn } from '../../domain/speech-entry.js';
import type {
  ClickOptions,
  FocusablePage,
  InputRecording,
  InputRecordOptions,
  NativeInput,
  PressKeysOptions,
  SetFocusOptions,
} from '../ports/in/native-input.js';
import type { BridgeApi, CaptureRequest, InputCapture, KeyPress } from '../ports/out/bridge-api.js';

interface NativeInputServiceDeps {
  api: Pick<
    BridgeApi,
    'status' | 'click' | 'pressKeys' | 'captureClick' | 'captureKeys' | 'focusWindow'
  >;
  /** The client's speech cursor: a recording moves it past the speech it returns. */
  cursor: SpeechCursor;
  /** The unique part of a title marker. Random, and passed in like the clock. */
  random: () => string;
}

/** Failures that mean "the bridge can't bring this window forward": the click is the fallback. */
const CANNOT_FOCUS: ReadonlySet<BridgeErrorKind> = new Set(['not-found', 'input-disabled']);

/** {@link NativeInput} on the bridge's native input endpoints (docs/usage/native-input.md). */
export class NativeInputService implements NativeInput {
  readonly #deps: NativeInputServiceDeps;

  constructor(deps: NativeInputServiceDeps) {
    this.#deps = deps;
  }

  async click(point: ScreenPoint, options: ClickOptions = {}): Promise<InputResult> {
    const { button, mark, signal } = options;
    return this.#deps.api.click({ x: point.x, y: point.y, button, mark }, { signal });
  }

  async pressKeys(
    keys: string | readonly string[],
    options: PressKeysOptions = {},
  ): Promise<InputResult> {
    return this.#deps.api.pressKeys(keyPress(keys, options), { signal: options.signal });
  }

  async recordClick(
    point: ScreenPoint,
    options: ClickOptions & InputRecordOptions = {},
  ): Promise<InputRecording> {
    const { button, mark, signal } = options;
    return this.#record(
      options,
      () =>
        this.#deps.api.captureClick(
          { x: point.x, y: point.y, button, mark, capture: captureRequest(options) },
          { signal },
        ),
      point,
    );
  }

  async recordKeys(
    keys: string | readonly string[],
    options: PressKeysOptions & InputRecordOptions = {},
  ): Promise<InputRecording> {
    return this.#record(options, () =>
      this.#deps.api.captureKeys(
        { ...keyPress(keys, options), capture: captureRequest(options) },
        { signal: options.signal },
      ),
    );
  }

  /**
   * Runs a capture as a recording. Like `SpeechCapture.record`, it consumes the speech up to its
   * end, so a later wait can't match it; nothing is consumed when it fails.
   */
  async #record(
    options: InputRecordOptions,
    capture: () => Promise<InputCapture>,
    point?: ScreenPoint,
  ): Promise<InputRecording> {
    // Taken before the request: an explicit move made while it runs wins.
    const cursor = this.#deps.cursor.track();
    const result = recording(await capture(), options, point);
    // No read to check a cursor here: the keys are sent, and `startSeq` is the bridge's newest.
    cursor.headWas(result.startSeq);
    cursor.advance(result.entries.at(-1)?.seq ?? result.startSeq);
    return result;
  }

  async focusBrowser(target: BrowserTarget, options?: CallOptions): Promise<FocusedWindow> {
    return this.#deps.api.focusWindow({ target }, options);
  }

  async setFocus(page: FocusablePage, options: SetFocusOptions = {}): Promise<void> {
    const { target, reload = false, signal } = options;
    if (reload && target !== undefined) {
      throw new TypeError('setFocus takes `target` or `reload`, not both');
    }
    if (reload && page.reload === undefined) {
      throw new TypeError('setFocus with `reload` needs a page with reload()');
    }
    signal?.throwIfAborted();
    // A window shows the title of its active tab only, and a click would hit that tab.
    await page.bringToFront?.();
    if (target === undefined && (await this.#bringToFront(page, { signal }))) {
      // The browser restores its window's focus, maybe the address bar: move it into the page.
      await page.bringToFront?.();
      return;
    }
    const geometry = parseWindowGeometry(await page.evaluate(READ_GEOMETRY_SCRIPT));
    const box = target === undefined ? undefined : await target.boundingBox();
    if (box === null) {
      throw new FocusError('The target element has no bounding box: is it visible?');
    }
    const point = reload ? contentCornerPoint(geometry) : clickPoint(geometry, box);
    // The caller may have given up while the page was being read: don't click then.
    signal?.throwIfAborted();
    await this.click(point, { signal });
    if (reload) await page.reload?.();
    // In a browser whose tabs are in the title bar, the click may have switched to another one.
    else if (target === undefined) await page.bringToFront?.();
  }

  /**
   * Asks the bridge to bring the page's window to the front, found by a marker put into
   * `document.title` for a moment. `null` when the bridge can't, so the caller clicks instead.
   */
  async #bringToFront(page: FocusablePage, options?: CallOptions): Promise<FocusedWindow | null> {
    const marker = focusMarker(this.#deps.random());
    const first = await this.#focusMarked(page, marker, options);
    // The page set its own title before the bridge saw the marker: once more, instead of a click.
    const { window } =
      first.window === null && first.markerLost
        ? await this.#focusMarked(page, marker, options)
        : first;
    return window;
  }

  /** One try of {@link #bringToFront}. `markerLost`: the page no longer had the marker after it. */
  async #focusMarked(
    page: FocusablePage,
    marker: string,
    options?: CallOptions,
  ): Promise<{ window: FocusedWindow | null; markerLost: boolean }> {
    // Checked before the page's title is changed.
    options?.signal?.throwIfAborted();
    const replaced = parseReplacedTitle(await page.evaluate(markTitleScript(marker)));
    let window: FocusedWindow | null = null;
    let restored: unknown;
    try {
      window = await this.#deps.api.focusWindow({ target: 'playwright', title: marker }, options);
    } catch (error) {
      if (!(error instanceof BridgeHttpError && CANNOT_FOCUS.has(error.kind))) throw error;
    } finally {
      // Best effort: a page that navigated or closed has lost the marker title anyway, and this
      // failure must not replace the answer or the error.
      restored = await page.evaluate(restoreTitleScript(marker, replaced)).catch(() => false);
    }
    return { window, markerLost: restored === false };
  }
}

function keyPress(
  keys: string | readonly string[],
  { delay, expectedTarget, mark }: PressKeysOptions,
): KeyPress {
  return {
    keys,
    delayMs: inputTime('delay', delay),
    mark,
    ...(expectedTarget === undefined || expectedTarget === 'any' ? {} : { expectedTarget }),
  };
}

function captureRequest(options: InputRecordOptions): CaptureRequest {
  return {
    quietForMs: inputTime('quietFor', options.quietFor),
    firstWithinMs: inputTime('firstWithin', options.firstWithin),
    timeoutMs: inputTime('timeout', options.timeout),
    settleMs: inputTime('settle', options.settle),
  };
}

/** A time sent to the bridge, checked before the request; omitted, the bridge's default applies. */
function inputTime(name: string, ms: number | undefined): number | undefined {
  return ms === undefined ? undefined : finiteDuration(name, ms);
}

/**
 * The bridge's answer as a recording. A `timeout` answer throws `SpeechTimeoutError`, as `record()`
 * does, with the click's `point` if there was one.
 */
function recording(
  capture: InputCapture,
  options: InputRecordOptions,
  point?: ScreenPoint,
): InputRecording {
  const truncated = capture.truncated || capture.omitted > 0;
  if (capture.status === 'timeout') {
    throw new SpeechTimeoutError(
      silenceFailure(
        options.quietFor ?? CAPTURE_DEFAULTS.quietFor,
        options.timeout ?? CAPTURE_DEFAULTS.timeout,
      ),
      capture.entries,
      { truncated, startSeq: capture.startSeq, window: capture.window, point },
    );
  }
  const { status, entries, startSeq, window } = capture;
  return {
    status,
    ...spokenIn(entries),
    truncated,
    startSeq,
    ...(window === undefined ? {} : { window }),
  };
}
