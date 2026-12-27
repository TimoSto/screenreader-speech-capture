import { createTextTest, type TextTest } from '@screenreader-speech-capture/shared/rules';
import { compileSay, isSayPattern, type WordsPattern } from './say-pattern.js';
import { isSpeech, type SpeechEntry } from './speech-entry.js';

/** What a wait looks for: a substring, a regular expression, whole words or a predicate. */
export type SpeechMatch = string | RegExp | WordsPattern | ((entry: SpeechEntry) => boolean);

interface MatchOptions {
  /** Ignore case and extra whitespace (strings and regular expressions; whole words always do). */
  normalize?: boolean | undefined;
}

export type SpeechMatcher = (entry: SpeechEntry) => boolean;

/** Builds the test for one {@link SpeechMatch}. Markers never match. */
export function toMatcher(match: SpeechMatch, options: MatchOptions = {}): SpeechMatcher {
  if (typeof match === 'function') return (entry) => isSpeech(entry) && match(entry);

  const test = textTest(match, options.normalize ?? false);
  if (test === undefined) throw new TypeError('The text to wait for must not be empty');
  return (entry) => isSpeech(entry) && test(entry.text);
}

/** `undefined`: an empty substring or no words. */
function textTest(match: string | RegExp | WordsPattern, normalize: boolean): TextTest | undefined {
  if (typeof match === 'object' && !(match instanceof RegExp)) {
    // Untyped callers: without this, a misspelled `words` would fail on a missing property.
    if (!isSayPattern(match)) {
      throw new TypeError('A match must be a string, a RegExp, { words } or a function');
    }
    // Whole words follow the rules of `say`, whatever `normalize` is.
    const say = compileSay(match, true);
    return say && ((text) => say.test(text));
  }
  return createTextTest(match, normalize);
}

/**
 * Feeds `entries` into an ordered search for `matchers` and returns the matches found so far
 * (`found` extended). Other entries may come in between. Done when the result has
 * `matchers.length` entries.
 */
export function advanceSequence(
  matchers: readonly SpeechMatcher[],
  found: readonly SpeechEntry[],
  entries: readonly SpeechEntry[],
): SpeechEntry[] {
  const result = [...found];
  for (const entry of entries) {
    const next = matchers[result.length];
    if (next === undefined) break;
    if (next(entry)) result.push(entry);
  }
  return result;
}
