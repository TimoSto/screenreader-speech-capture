// A walk with a key: one press after another, each with the speech it caused
// (docs/usage/client.md#walking-with-a-key).
import { createTextTest, type TextTest } from '@screenreader-speech-capture/shared/rules';
import type { ForegroundWindow } from './native-input.js';
import type { SpeechEntry } from './speech-entry.js';

/**
 * The focused element after a press, read from the browser's accessibility tree: a diagnostic for
 * a failure or a review, not an expected value.
 */
export interface FocusedElement {
  role: string;
  /** The accessible name; empty when it has none. */
  name: string;
}

/** One press of a walk that said something: what a recording of it returns, without `status`. */
export interface WalkStep {
  /** The texts of `entries` joined with a space; never empty in a step. */
  text: string;
  entries: SpeechEntry[];
  truncated: boolean;
  startSeq: number;
  window?: ForegroundWindow | null | undefined;
  /** Missing: nothing in the page had focus, or it couldn't be read. */
  focused?: FocusedElement | undefined;
}

/** `max` of a walk: an integer of at least 1. */
export function checkWalkMax(max: number): void {
  if (!Number.isInteger(max) || max < 1) {
    throw new RangeError(`max must be an integer of at least 1, got ${max}`);
  }
}

/** One thing a stop of `expectWalk` has to hear: a substring or a regular expression. */
export type SayPattern = string | RegExp;

/**
 * One stop of `expectWalk`: what its press has to say, and the caller's own check after it
 * (docs/usage/client.md#asserting-a-walk).
 */
export interface WalkStop {
  /**
   * What the press has to say: every pattern has to match its whole text, in any order, with case
   * and extra whitespace ignored. `null`: the speech is not asserted.
   */
  say: SayPattern | readonly SayPattern[] | null;
  /**
   * Runs after the press, with its step, such as `() => expect(button).toBeFocused()`; throwing or
   * rejecting fails the stop. Runs also when the speech didn't match, so the error tells both apart.
   */
  check?: ((step: WalkStep) => unknown) | undefined;
  /** Names the stop in the error. Default: none, the press number only. */
  label?: string | undefined;
  /** Added to the error of this stop only: what explains a failure but isn't checked. */
  note?: string | undefined;
}

/** A stop's `say` as tests: none for `null`. Rejects an empty substring. */
export function sayTests(say: WalkStop['say']): { pattern: SayPattern; test: TextTest }[] {
  if (say === null) return [];
  const patterns: readonly SayPattern[] =
    typeof say === 'string' || say instanceof RegExp ? [say] : say;
  return patterns.map((pattern) => {
    const test = createTextTest(pattern, true);
    if (test === undefined) throw new TypeError('say must not hold an empty string');
    return { pattern, test };
  });
}

/** The patterns of `tests` that `text` doesn't match, in their order. */
export function missingSay(
  tests: readonly { pattern: SayPattern; test: TextTest }[],
  text: string,
): SayPattern[] {
  return tests.filter(({ test }) => !test(text)).map(({ pattern }) => pattern);
}

/** `"Sign in"` or `/Sign in/i`, for a walk's error message. */
export function describePattern(pattern: SayPattern): string {
  return typeof pattern === 'string' ? JSON.stringify(pattern) : String(pattern);
}

/**
 * The test for `until`: whether a step's whole text (its entries joined with a space, so a
 * pattern can span them) reaches the walk's end. Case-sensitive; `g` / `y` are dropped.
 */
export function walkEndTest(until: string | RegExp): (text: string) => boolean {
  const test = createTextTest(until, false);
  if (test === undefined) throw new TypeError('until must not be empty');
  return test;
}

/** The longest name a walk's error message shows of a focused element. */
const NAME_IN_MESSAGE = 80;

/** `textbox "Email"`, for a walk's error message. */
export function describeFocused({ role, name }: FocusedElement): string {
  const shown = name.length > NAME_IN_MESSAGE ? `${name.slice(0, NAME_IN_MESSAGE - 1)}…` : name;
  return shown === '' ? role : `${role} ${JSON.stringify(shown)}`;
}
