// What a step has to say: the patterns of `expectWalk`'s `say`, `walkKeys`' `until` and the
// speech matchers (docs/usage/client.md#asserting-what-was-said). The waits take whole words too.
import { normalizeText } from '@screenreader-speech-capture/shared/rules';

/**
 * Whole words: no letter, combining mark, digit, `_` or `-` may touch them. Variation selectors
 * and the enclosing keycap mark are allowed. Case is ignored, with any whitespace between the
 * words. `{ words: 'Listen' }` doesn't match "Listening".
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
   * The first match at or after `from`. Positions refer to the text prepared by {@link compileSay}.
   * Chain matches on the same text with the same preparation.
   */
  find(text: string, from: number): SaidAt | undefined;
}

// Keep the dot in a lowercased İ inside the word, but allow an emoji's selector or keycap mark.
const WORD_CHAR = '(?![\\p{Variation_Selector}\\u20E3])[\\p{L}\\p{M}\\p{N}_-]';

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Compiles `pattern`. Substrings compare in NFC and regular expressions test the original text.
 * With `normalize`, both use `normalizeText` on the text, a substring goes through it too and a
 * regular expression gets the `i` flag, as in `createTextTest`. Whole words always use
 * `normalizeText` on both sides. Returns `undefined` for an empty substring or no words.
 */
export function compileSay(pattern: SayPattern, normalize: boolean): SayTest | undefined {
  if (pattern instanceof RegExp) {
    let flags = pattern.flags.replace(/[gy]/g, '') + 'g';
    if (normalize && !flags.includes('i')) flags += 'i';
    const regExp = new RegExp(pattern.source, flags);
    return sayTest(pattern, regExp, normalize ? normalizeText : (text) => text);
  }
  if (typeof pattern === 'string') {
    const prepare = normalize ? normalizeText : (text: string) => text.normalize('NFC');
    const needle = prepare(pattern);
    if (needle === '') return undefined;
    return sayTest(pattern, new RegExp(escapeRegExp(needle), 'g'), prepare);
  }
  const words = normalizeText(pattern.words);
  if (words === '') return undefined;
  const regExp = new RegExp(`(?<!${WORD_CHAR})${escapeRegExp(words)}(?!${WORD_CHAR})`, 'giu');
  return sayTest(pattern, regExp, normalizeText);
}

/** Run a global regular expression on the text prepared for its kind of pattern. */
function sayTest(pattern: SayPattern, regExp: RegExp, prepare: (text: string) => string): SayTest {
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

/**
 * The patterns of `tests` that can't be ruled out: `said` doesn't match them, but some of its speech
 * is missing. None when it is complete.
 */
export function unsettledSay(
  tests: readonly SayTest[],
  said: { readonly text: string; readonly truncated: boolean },
): SayPattern[] {
  return said.truncated ? missingSay(tests, said.text) : [];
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
