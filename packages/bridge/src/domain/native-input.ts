// What native input and window focus talk about (docs/usage/native-input.md). Both the driving
// and the driven ports use these.
import {
  API_LIMITS,
  MOUSE_BUTTONS,
  type FOCUS_TARGETS,
} from '@screenreader-speech-capture/shared/rules';
import { SERVICE_TITLES, type ServiceName } from './child-service.js';
import { invalidField } from './errors.js';
import { type KeyChord, parseKeyChord } from './key-chord.js';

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

/** The service whose process tree holds a target's browser windows, and its name in messages. */
export interface TargetService {
  readonly service: ServiceName;
  readonly name: string;
}

export const BROWSER_TARGETS: Readonly<Record<FocusTarget, TargetService>> = {
  mcp: { service: 'mcp', name: SERVICE_TITLES.mcp },
  playwright: { service: 'playwright', name: `the ${SERVICE_TITLES.playwright}` },
};

/** What the service found out about the window in front, for {@link checkTarget}. */
export interface TargetFacts {
  /** The pid of the target's service; `null` if it isn't running. */
  readonly root: number | null;
  /** The window in front: `null` if there is none, `undefined` where windows can't be read. */
  readonly foreground?: ForegroundWindow | null;
  /** Why reading the window or the process tree failed. */
  readonly unreadable?: string;
  /** `root` and every process below it; known once the window in front is. */
  readonly tree?: ReadonlySet<number>;
}

/**
 * Whether input may go to the window in front: `ok`, or why not. It says no whenever it can't be
 * told (docs/implementation/decisions.md, "Keys can require a browser, not a window"). `window` is
 * the one in front when there is one (`null`: none), for the error's details.
 */
export type TargetVerdict =
  | { readonly ok: true; readonly window: ForegroundWindow }
  | { readonly ok: false; readonly reason: string; readonly window?: ForegroundWindow | null };

export function checkTarget(target: FocusTarget, facts: TargetFacts): TargetVerdict {
  const { name } = BROWSER_TARGETS[target];
  const { root, foreground, unreadable, tree } = facts;
  if (root === null) return { ok: false, reason: `${name} is not running` };
  if (unreadable !== undefined)
    return { ok: false, reason: `the window in front could not be checked (${unreadable})` };
  if (foreground === undefined) return { ok: false, reason: 'the bridge cannot read windows here' };
  if (foreground === null) return { ok: false, reason: 'no window is in front', window: null };
  if (tree === undefined || !isWindowOfTarget(foreground, tree)) {
    return {
      ok: false,
      reason:
        `the window in front ("${foreground.title}", pid ${foreground.pid}) does not belong to ` +
        `the browser of ${name}`,
      window: foreground,
    };
  }
  return { ok: true, window: foreground };
}

/** The browser a request names in `field`; `invalid` for any other value. */
export function parseTarget(field: string, value: string): TargetService {
  if (!Object.hasOwn(BROWSER_TARGETS, value))
    throw invalidField(field, 'must be mcp or playwright');
  return BROWSER_TARGETS[value as FocusTarget];
}

/** A click the bridge accepts, with the label of its marker in the speech log. */
export interface ClickInput {
  readonly x: number;
  readonly y: number;
  readonly button: MouseButton;
  readonly label: string;
}

/** Checks a click request: integer coordinates within the limit and a known button. */
export function clickInput(x: number, y: number, button: string): ClickInput {
  const { coordinate } = API_LIMITS.input;
  for (const [field, value] of [
    ['x', x],
    ['y', y],
  ] as const) {
    if (!Number.isInteger(value) || Math.abs(value) > coordinate) {
      throw invalidField(field, `must be an integer from -${coordinate} to ${coordinate}`);
    }
  }
  if (!isMouseButton(button)) throw invalidField('button', 'must be left, right or middle');
  return { x, y, button, label: `click: ${button} ${x},${y}` };
}

function isMouseButton(value: string): value is MouseButton {
  return (MOUSE_BUTTONS as readonly string[]).includes(value);
}

/** A key sequence the bridge accepts, with its marker label and its text for logs and errors. */
export interface KeySequence {
  readonly chords: readonly KeyChord[];
  /** The marker label: chords separated by a space, whatever spaces a chord was written with. */
  readonly label: string;
  /** For log lines and errors. */
  readonly text: string;
}

/** Checks a request's keys: one chord or a non-empty sequence of at most `maxKeys`. */
export function keySequence(keys: string | readonly string[]): KeySequence {
  const { maxKeys } = API_LIMITS.input;
  const list = typeof keys === 'string' ? [keys] : keys;
  if (list.length === 0 || list.length > maxKeys) {
    throw invalidField('keys', `must hold 1 to ${maxKeys} chords`);
  }
  return {
    chords: list.map(parseKeyChord),
    label: `keys: ${list.map((chord) => chord.replace(/\s+/g, '')).join(' ')}`,
    text: `keys ${list.join(' ')}`,
  };
}
