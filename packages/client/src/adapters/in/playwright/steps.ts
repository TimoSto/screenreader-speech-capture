// The titles of the fixture's `test.step`s (docs/usage/client.md#steps-in-the-report). A step's
// title is fixed when it starts, so what a press said is the title of an empty step inside it.
import { normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ScreenPoint } from '../../../domain/native-input.js';
import { describePattern, isSayPattern, type SayPattern } from '../../../domain/say-pattern.js';

/** The longest speech or URL a step title quotes; the rest is cut to `…`. */
export const SAID_TITLE_MAX = 120;

export const FOCUS_TITLE = 'focus the browser window';

export const NAVIGATION_TITLE = 'record the navigation';

/** `open /form`, `open the base URL`; a long URL (`data:`) is cut like speech. */
export function gotoTitle(url: string): string {
  return `open ${url === '' ? 'the base URL' : cutText(url)}`;
}

/** `press Tab` or `press h, h`. */
export function pressTitle(keys: string | readonly string[]): string {
  return `press ${(typeof keys === 'string' ? [keys] : keys).join(', ')}`;
}

/** `click at 10, 20`. */
export function clickTitle(point: ScreenPoint): string {
  return `click at ${point.x}, ${point.y}`;
}

/** `walk Tab, 5 presses` or `walk Tab until "Save"`. */
export function walkTitle(
  key: string,
  walk: { max?: number | undefined; until?: SayPattern | undefined },
) {
  if (walk.until !== undefined) return `walk ${key} until ${describePattern(walk.until)}`;
  return `walk ${key}, ${plural(walk.max ?? 0, 'press', 'presses')}`;
}

/** `walk Tab to "Save"`. */
export function walkToTitle(key: string, until: SayPattern): string {
  return `walk ${key} to ${describePattern(until)}`;
}

/** `ask the focus until "Save"`. */
export function sayAtFocusTitle(say: SayPattern | readonly SayPattern[]): string {
  const patterns = isSayPattern(say) ? [say] : say;
  return `ask the focus until ${patterns.map(describePattern).join(', ')}`;
}

/** The most runs of one key that the title of a walk of several keys lists. */
const KEY_RUNS_IN_TITLE = 3;

/**
 * `expect walk Tab, 3 stops`; with stops that press other keys `expect walk Tab ×2, Enter, 3 stops`,
 * or `expect walk Tab and 2 other keys, 9 stops` when they change more often.
 */
export function expectWalkTitle(
  key: string,
  stops: readonly { key?: string | undefined }[],
): string {
  const runs: { key: string; presses: number }[] = [];
  for (const stop of stops) {
    const pressKey = stop.key ?? key;
    const last = runs.at(-1);
    if (last?.key === pressKey) last.presses++;
    else runs.push({ key: pressKey, presses: 1 });
  }
  const count = plural(stops.length, 'stop', 'stops');
  if (runs.every((run) => run.key === key)) return `expect walk ${key}, ${count}`;
  if (runs.length > KEY_RUNS_IN_TITLE) {
    const others = new Set(runs.map((run) => run.key));
    others.delete(key);
    return `expect walk ${key} and ${plural(others.size, 'other key', 'other keys')}, ${count}`;
  }
  const listed = runs.map((run) => (run.presses === 1 ? run.key : `${run.key} ×${run.presses}`));
  return `expect walk ${listed.join(', ')}, ${count}`;
}

/** `→ "Save, button"`, cut after {@link SAID_TITLE_MAX} characters; `→ nothing said`. */
export function saidTitle(text: string): string {
  if (text === '') return '→ nothing said';
  return `→ ${JSON.stringify(cutText(text))}`;
}

function cutText(text: string): string {
  return text.length > SAID_TITLE_MAX ? `${text.slice(0, SAID_TITLE_MAX)}…` : text;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Where a step is shown in the source, as Playwright's `test.step` takes it. */
export interface StepLocation {
  file: string;
  line: number;
  column: number;
}

const FRAME = /^\s*at (?:.*? \()?(.+?):(\d+):(\d+)\)?$/;

/**
 * The caller of the function that made `error`: the second frame of its stack, as a path with the
 * platform's separators (a source-mapped stack on Windows has `D:/…`). `undefined` when the stack
 * can't be read, so Playwright finds a location itself.
 */
export function callerOf(error: Error): StepLocation | undefined {
  const frames = (error.stack ?? '').split('\n').filter((line) => /^\s*at /.test(line));
  const match = FRAME.exec(frames[1] ?? '');
  if (match === null) return undefined;
  const [, file, line, column] = match as unknown as [string, string, string, string];
  return {
    file: file.startsWith('file://') ? fileURLToPath(file) : normalize(file),
    line: Number(line),
    column: Number(column),
  };
}

/**
 * The `location` option of a step at the caller of the function that made `error`; none when the
 * stack can't be read.
 */
export function stepAt(error: Error): { location?: StepLocation } {
  const location = callerOf(error);
  return location === undefined ? {} : { location };
}
