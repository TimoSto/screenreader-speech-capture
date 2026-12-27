// What a step has to say: the patterns of `expectWalk`'s `say`, `walkKeys`' `until` and the
// speech matchers (docs/usage/client.md#asserting-what-was-said). The waits take whole words too.
import { normalizeText } from '@screenreader-speech-capture/shared/rules';

/**
 * Whole words: matches only where no letter, digit, `_` or `-` comes right before or after, case
 * ignored, any whitespace between the words. `{ words: 'Listen' }` doesn't match "Listening".
 */
export interface WordsPattern {
  readonly words: string;
}

/** One thing a step has to say: a substring, a regular expression or whole words. */
export type SayPattern = string | RegExp | WordsPattern;

/** Whether `value` is one pattern, not a list of them. */
export function isSayPattern(value: unknown): value is SayPattern {
  return (
    typeof value === 'string' ||
    value instanceof RegExp ||
    (typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      typeof (value as { words?: unknown }).words === 'string')
  );
}

/** Where a pattern matched, in the text as the test prepared it. */
export interface SaidAt {
  start: number;
  end: number;
}

/** A pattern, compiled once for one way of matching. */
export interface SayTest {
  readonly pattern: SayPattern;
  /** Whether `text` says it. */
  test(text: string): boolean;
  /** How often `text` says it, the matches not overlapping. */
  count(text: string): number;
  /**
   * The first match at or after `from`. Positions are in `text` as prepared (normalized, with
   * `normalize`), so pass the same `text` to every call that chains them.
   */
  find(text: string, from: number): SaidAt | undefined;
}

/** A letter, digit, `_` or `-`: what may not touch whole words. */
const WORD_CHAR = '[\\p{L}\\p{N}_-]';

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Compiles `pattern`. With `normalize`, the text goes through `normalizeText` (as does a
 * substring) and a regular expression gets the `i` flag, the rule of `createTextTest` (a test
 * compares the two). Whole words always ignore case and extra whitespace. `undefined`: an empty
 * substring or no words; callers report that in their own way.
 */
export function compileSay(pattern: SayPattern, normalize: boolean): SayTest | undefined {
  const regExp = sayRegExp(pattern, normalize);
  if (regExp === undefined) return undefined;
  const prepare = normalize ? normalizeText : (text: string) => text;

  const find = (text: string, from: number): SaidAt | undefined => {
    regExp.lastIndex = from;
    const match = regExp.exec(prepare(text));
    return match === null ? undefined : { start: match.index, end: match.index + match[0].length };
  };
  return {
    pattern,
    test: (text) => find(text, 0) !== undefined,
    // `matchAll` moves on from an empty match by a whole character: with the `u` flag, that can be two code units.
    count: (text) => {
      regExp.lastIndex = 0;
      return [...prepare(text).matchAll(regExp)].length;
    },
    find,
  };
}

/** `pattern` as one global regular expression; `undefined` when it is empty. */
function sayRegExp(pattern: SayPattern, normalize: boolean): RegExp | undefined {
  if (pattern instanceof RegExp) {
    let flags = pattern.flags.replace(/[gy]/g, '') + 'g';
    if (normalize && !flags.includes('i')) flags += 'i';
    return new RegExp(pattern.source, flags);
  }
  if (typeof pattern === 'string') {
    const needle = normalize ? normalizeText(pattern) : pattern;
    return needle === '' ? undefined : new RegExp(escapeRegExp(needle), 'g');
  }
  const words = pattern.words.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return undefined;
  const body = words.map(escapeRegExp).join('\\s+');
  return new RegExp(`(?<!${WORD_CHAR})${body}(?!${WORD_CHAR})`, 'giu');
}

/** A stop's or matcher's patterns as tests, case and extra whitespace ignored. */
export function sayTests(
  say: SayPattern | readonly SayPattern[] | null | undefined,
  name = 'say',
): SayTest[] {
  if (say === null || say === undefined) return [];
  const patterns: readonly SayPattern[] = isSayPattern(say) ? [say] : say;
  return patterns.map((pattern) => {
    const test = compileSay(pattern, true);
    if (test === undefined)
      throw new TypeError(`${name} must not hold an empty string or no words`);
    return test;
  });
}

/** Whether two patterns are the same: the same text, the same expression and flags, the same words. */
export function samePattern(a: SayPattern, b: SayPattern): boolean {
  if (typeof a === 'string' || typeof b === 'string') return a === b;
  if (a instanceof RegExp || b instanceof RegExp) {
    return (
      a instanceof RegExp && b instanceof RegExp && a.source === b.source && a.flags === b.flags
    );
  }
  return a.words === b.words;
}

/** The patterns of `tests` that `text` matches, in their order. */
export function saidOf(tests: readonly SayTest[], text: string): SayPattern[] {
  return tests.filter((test) => test.test(text)).map(({ pattern }) => pattern);
}

/** The patterns of `tests` that `text` doesn't match, in their order. */
export function missingSay(tests: readonly SayTest[], text: string): SayPattern[] {
  return tests.filter((test) => !test.test(text)).map(({ pattern }) => pattern);
}

/** `"Sign in"`, `/Sign in/i` or `words "Sign in"`, for an error message. */
export function describePattern(pattern: SayPattern): string {
  if (typeof pattern === 'string') return JSON.stringify(pattern);
  if (pattern instanceof RegExp) return String(pattern);
  return `words ${JSON.stringify(pattern.words)}`;
}

/**
 * The test for `until`: whether a step's whole text (its entries joined with a space, so a
 * pattern can span them) reaches the walk's end. The rules of `say`: case and extra whitespace are
 * ignored (`g` / `y` are dropped).
 */
export function walkEndTest(until: SayPattern): (text: string) => boolean {
  const test = compileSay(until, true);
  if (test === undefined) throw new TypeError('until must not be empty');
  return (text) => test.test(text);
}
