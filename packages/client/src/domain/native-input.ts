import type { FOCUS_TARGETS, MOUSE_BUTTONS } from '@screenreader-speech-capture/shared/rules';
import { FocusError } from './errors.js';

/** A point on the screen in physical pixels (what the bridge's native click takes). */
export interface ScreenPoint {
  x: number;
  y: number;
}

export type MouseButton = (typeof MOUSE_BUTTONS)[number];

/** Whose browser the bridge brings to the front: one of the Playwright server. */
export type BrowserTarget = (typeof FOCUS_TARGETS)[number];

/** Whose browser must be in front for keys to be sent. */
export type ExpectedTarget = BrowserTarget;

/** The window the bridge brought to the front. */
export interface FocusedWindow {
  title: string;
  /** The process that owns it, on the VM. */
  pid: number;
}

/** The foreground window on the VM when input was sent. */
export interface ForegroundWindow {
  /** Empty for a window without a title. */
  title: string;
  /** The process that owns it, on the VM. */
  pid: number;
}

/** What the bridge says about input it sent. */
export interface InputResult {
  /**
   * The window that was in front right before the input, so the one that got it unless it changed
   * since. `null`: no window was in front. Missing: the bridge can't tell (not Windows). See
   * docs/usage/native-input.md#which-window-received-the-input.
   */
  window?: ForegroundWindow | null | undefined;
}

/**
 * A marker for `document.title`, so the bridge can tell this page's window from the other
 * windows of the Playwright server's browsers. `random` gives the unique part.
 */
export function focusMarker(random: string): string {
  return `sr-focus-${random}`;
}

/** What {@link markTitleScript} found in the page. */
export interface ReplacedTitle {
  title: string;
  /** The page had no `<title>` yet (its head is still loading): the marker created one. */
  created: boolean;
}

/** The `<title>` that `document.title` reads and sets; an SVG can hold others. */
const TITLE_ELEMENT = `[...document.getElementsByTagName('title')].find((e) => e instanceof HTMLTitleElement)`;

/** Script a page evaluates to take `marker` as its title. Answers a {@link ReplacedTitle}. */
export function markTitleScript(marker: string): string {
  return `(() => {
    const replaced = { title: document.title, created: ${TITLE_ELEMENT} === undefined };
    document.title = ${JSON.stringify(marker)};
    return replaced;
  })()`;
}

/**
 * Script a page evaluates to get back the title that `marker` replaced. It leaves a title alone
 * that the page, or the next page, set in the meantime, and answers `false` then. A `<title>` the
 * marker created is removed: an empty one would win over the page's own, which comes after it.
 */
export function restoreTitleScript(marker: string, replaced: ReplacedTitle): string {
  const restore = replaced.created
    ? `${TITLE_ELEMENT}?.remove()`
    : `document.title = ${JSON.stringify(replaced.title)}`;
  return `(() => {
    if (document.title !== ${JSON.stringify(marker)}) return false;
    ${restore};
    return true;
  })()`;
}

/** Reads the answer of {@link markTitleScript}; an odd one counts as a page without a title. */
export function parseReplacedTitle(answer: unknown): ReplacedTitle {
  const { title, created } = (answer ?? {}) as Partial<Record<keyof ReplacedTitle, unknown>>;
  return { title: typeof title === 'string' ? title : '', created: created === true };
}

/**
 * What a browser page reports about its window (`window.screenX`, …), in CSS pixels, plus the
 * ratio that turns them into physical pixels.
 */
export interface WindowGeometry {
  screenX: number;
  screenY: number;
  outerWidth: number;
  outerHeight: number;
  innerWidth: number;
  innerHeight: number;
  devicePixelRatio: number;
}

/** An element's box in CSS pixels, relative to the page's viewport (Playwright's `boundingBox`). */
export interface ElementBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How far below the window's top edge the default click lands, in CSS pixels. */
const TITLE_BAR_OFFSET = 12;

/**
 * Where to click so the window becomes the foreground window, in physical pixels.
 *
 * Without `target`: the middle of the window's top edge, inside the title bar, which doesn't do
 * anything to the page (docs/usage/native-input.md). With `target`: the centre of the element.
 * The browser's own frame (tabs, address bar) is what the window's outer size has beyond its
 * inner size; the left, right and bottom borders are the same width, so they are split evenly.
 */
export function clickPoint(geometry: WindowGeometry, target?: ElementBox): ScreenPoint {
  const { screenX, screenY, outerWidth, outerHeight, innerWidth, innerHeight } = geometry;
  const scale = geometry.devicePixelRatio > 0 ? geometry.devicePixelRatio : 1;
  const border = Math.max(0, (outerWidth - innerWidth) / 2);
  const frameHeight = Math.max(0, outerHeight - innerHeight - border);
  const [x, y] =
    target === undefined
      ? [screenX + outerWidth / 2, screenY + Math.min(TITLE_BAR_OFFSET, outerHeight / 2)]
      : [
          screenX + border + target.x + target.width / 2,
          screenY + frameHeight + target.y + target.height / 2,
        ];
  return { x: Math.round(x * scale), y: Math.round(y * scale) };
}

/**
 * The top-left corner of the page content, in physical pixels: where the web page starts, below
 * the browser's tabs and address bar. Lands 1 CSS pixel inside, so it hits the page and not the
 * window border.
 */
export function contentCornerPoint(geometry: WindowGeometry): ScreenPoint {
  return clickPoint(geometry, { x: 1, y: 1, width: 0, height: 0 });
}

/** Script a page evaluates to report its window geometry. */
export const READ_GEOMETRY_SCRIPT = `({
  screenX: window.screenX,
  screenY: window.screenY,
  outerWidth: window.outerWidth,
  outerHeight: window.outerHeight,
  innerWidth: window.innerWidth,
  innerHeight: window.innerHeight,
  devicePixelRatio: window.devicePixelRatio,
})`;

/** Checks what the page answered to {@link READ_GEOMETRY_SCRIPT}. */
export function parseWindowGeometry(value: unknown): WindowGeometry {
  const record =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const read = (key: keyof WindowGeometry): number => {
    const n = record[key];
    if (typeof n !== 'number' || !Number.isFinite(n)) {
      throw new FocusError(`The page did not report its window geometry: ${JSON.stringify(value)}`);
    }
    return n;
  };
  return {
    screenX: read('screenX'),
    screenY: read('screenY'),
    outerWidth: read('outerWidth'),
    outerHeight: read('outerHeight'),
    innerWidth: read('innerWidth'),
    innerHeight: read('innerHeight'),
    devicePixelRatio: read('devicePixelRatio'),
  };
}
