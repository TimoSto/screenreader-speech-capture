import { describe, expect, it } from 'vitest';
import type { SpeechEntry } from './speech-entry.js';
import { advanceSequence, toMatcher } from './text-match.js';

let seq = 0;
const entry = (text: string, kind: SpeechEntry['kind'] = 'speech'): SpeechEntry => ({
  seq: ++seq,
  kind,
  text,
  receivedAt: '2026-01-01T00:00:00.000Z',
  source: kind === 'speech' ? 'tcp' : 'api',
  voice: null,
  connectionId: null,
  sessionId: null,
  level: 'info',
});

describe('toMatcher', () => {
  it('matches strings and regexes (rules in packages/shared/src/rules/text-match.ts)', () => {
    expect(toMatcher('Submit')(entry('Submit, button'))).toBe(true);
    expect(toMatcher(/^edit/, { normalize: true })(entry('  Edit'))).toBe(true);
  });

  it('calls a predicate, and never matches markers', () => {
    expect(toMatcher((e) => e.text.length === 3)(entry('abc'))).toBe(true);
    expect(toMatcher(() => true)(entry('abc', 'marker'))).toBe(false);
    expect(toMatcher('abc')(entry('abc', 'marker'))).toBe(false);
  });

  it('respects case for strings and regexes unless normalize is set', () => {
    expect(toMatcher('submit')(entry('Submit'))).toBe(false);
    expect(toMatcher(/submit/)(entry('Submit'))).toBe(false);
  });

  it.each([undefined, false, true])(
    'matches whole words, case and extra whitespace ignored (normalize: %s)',
    (normalize) => {
      const test = toMatcher({ words: 'save as' }, { normalize });
      expect(test(entry('Save  As, button'))).toBe(true);
      expect(test(entry('Save aside'))).toBe(false);
      expect(test(entry('Auto-save as'))).toBe(false);
      expect(test(entry('Save as', 'marker'))).toBe(false);
    },
  );

  it('waits for canonically equivalent strings and whole words by default', () => {
    expect(toMatcher('Größe')(entry('Gro\u0308ße'))).toBe(true);
    expect(toMatcher({ words: 'İstanbul' })(entry('İstanbul, button'))).toBe(true);
  });

  it('rejects no words, and an object that is no pattern', () => {
    expect(() => toMatcher({ words: ' ' })).toThrow('must not be empty');
    for (const bad of [{ word: 'Save' }, { words: 1 }, ['Save'], null]) {
      expect(() => toMatcher(bad as never)).toThrow('A match must be');
    }
  });

  it('rejects an empty string', () => {
    expect(() => toMatcher('')).toThrow(TypeError);
    expect(() => toMatcher(' ', { normalize: true })).toThrow(TypeError);
  });
});

describe('advanceSequence', () => {
  it('continues where it left off and needs one entry per match', () => {
    const matchers = ['a', 'b', 'c'].map((m) => toMatcher(m));
    const first = advanceSequence(matchers, [], [entry('a b'), entry('x')]);
    expect(first.map((e) => e.text)).toEqual(['a b']);
    const second = advanceSequence(matchers, first, [entry('b'), entry('c'), entry('a')]);
    expect(second.map((e) => e.text)).toEqual(['a b', 'b', 'c']);
  });
});
