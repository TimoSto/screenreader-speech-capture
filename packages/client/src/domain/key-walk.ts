// A walk with a key: one press after another, each with the speech it caused
// (docs/usage/client.md#walking-with-a-key).
import { createTextTest } from '@screenreader-speech-capture/shared/rules';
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
