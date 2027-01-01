import { createTextTest } from '@screenreader-speech-capture/shared/rules';
import { describe, expect, it } from 'vitest';
import {
  compileSay,
  describePattern,
  isSayPattern,
  missingSay,
  sayTests,
  walkEndTest,
  type SayPattern,
} from './say-pattern.js';

const normalized = (pattern: SayPattern) => compileSay(pattern, true)!;

describe('walkEndTest', () => {
  it('matches the whole text of a step, so a pattern spans its utterances', () => {
    expect(walkEndTest(/Sign in/)('Sign in button')).toBe(true);
    expect(walkEndTest('in button')('Sign in button')).toBe(true);
  });

  it('follows the rules of say: case and extra whitespace ignored', () => {
    expect(walkEndTest(/sign in/)('Sign  In')).toBe(true);
    expect(walkEndTest('sign in')('Sign\nIN button')).toBe(true);
    expect(walkEndTest({ words: 'sign in' })('Sign  In button')).toBe(true);
    expect(walkEndTest({ words: 'Sign' })('Signed in')).toBe(false);
  });

  it('keeps no state between steps, even with g or y', () => {
    for (const until of [/Sign/g, /Sign/y, { words: 'Sign' }]) {
      const test = walkEndTest(until);
      expect([test('Sign in'), test('Sign in'), test('Sign in')]).toEqual([true, true, true]);
    }
  });

  it('rejects an empty substring and no words', () => {
    expect(() => walkEndTest('')).toThrow(TypeError);
    expect(() => walkEndTest({ words: '  ' })).toThrow(TypeError);
  });
});

describe('sayTests and missingSay', () => {
  it('lists the patterns a text misses, in their order, ignoring case and extra whitespace', () => {
    const tests = sayTests([/sign in/, 'BUTTON', /Help/, 'in  but', { words: 'Sign' }]);
    expect(missingSay(tests, 'Sign in   button')).toEqual([/Help/]);
  });

  it('takes one pattern, and none for null', () => {
    expect(missingSay(sayTests('Email'), 'email, edit')).toEqual([]);
    expect(missingSay(sayTests(/Phone/g), 'Email')).toEqual([/Phone/g]);
    expect(missingSay(sayTests({ words: 'mail' }), 'Email')).toEqual([{ words: 'mail' }]);
    expect(sayTests(null)).toEqual([]);
  });

  it('rejects an empty substring or no words', () => {
    expect(() => sayTests(['a', ' '])).toThrow(TypeError);
    expect(() => sayTests({ words: '' })).toThrow(TypeError);
  });
});

describe('whole words', () => {
  const said = (words: string, text: string) => normalized({ words }).test(text);

  it('needs whole words: no letter, digit, _ or - may touch them', () => {
    expect(said('Listen', 'Listen button')).toBe(true);
    expect(said('Listen', 'Listening')).toBe(false);
    expect(said('Listen', 'pre-Listen')).toBe(false);
    expect(said('Listen', 'Listen_1')).toBe(false);
    expect(said('Seq', 'Seq2')).toBe(false);
    expect(said('Listen', '(Listen)')).toBe(true);
  });

  it('ignores case, and any whitespace between the words', () => {
    expect(said('start a session', 'Start\na   Session, button')).toBe(true);
    expect(said('Start a session', 'Start asession')).toBe(false);
  });

  it('keeps the dot of a lowercased İ inside the word', () => {
    expect(said('İstanbul', 'İstanbul')).toBe(true);
    expect(compileSay({ words: 'İstanbul' }, false)?.test('İstanbul')).toBe(true);
    expect(said('Istanbul', 'İstanbul')).toBe(false);
    expect(said('i', 'İstanbul')).toBe(false);
    expect(said('stanbul', 'İstanbul')).toBe(false);
  });

  it.each([
    ['Warning', '⚠\uFE0FWarning'],
    ['❤', '❤\uFE0F'],
    ['Warning', '1\uFE0F\u20E3Warning'],
    ['1', '1\u20E3'],
  ])('allows an emoji selector or keycap mark next to %s in %s', (words, text) => {
    expect(said(words, text)).toBe(true);
  });

  it('treats letters outside ASCII as letters', () => {
    expect(said('Größe', 'Puffergröße')).toBe(false);
    expect(said('Größe', 'Größe des Puffers')).toBe(true);
    expect(said('über', 'Darüber')).toBe(false);
  });

  it('matches punctuation and regular expression characters literally', () => {
    expect(said('Make the screen reader speak.', 'Make the screen reader speak. Button')).toBe(
      true,
    );
    expect(said('Make the screen reader speak.', 'Make the screen reader speakx')).toBe(false);
    expect(said('Insert+T (1/2)', 'Send Insert+T (1/2) button')).toBe(true);
  });
});

describe('count and find', () => {
  it('counts matches that do not overlap', () => {
    expect(normalized({ words: 'Seq' }).count('Seq 1, Seq 2, Sequence')).toBe(2);
    expect(normalized('aa').count('aaaa')).toBe(2);
    expect(normalized(/warning/g).count('Warning: a. WARNING: b.')).toBe(2);
    expect(normalized('x').count('')).toBe(0);
  });

  it('ends on an empty match before a character of two code units', () => {
    expect(normalized(/x*/u).count('a😀')).toBe(3);
  });

  it('counts an empty match once per place', () => {
    expect(normalized(/(?:)/).count('ab')).toBe(3);
  });

  it('finds the first match at or after a position', () => {
    const test = normalized({ words: 'step' });
    const text = 'Step 1. Step 2.';
    expect(test.find(text, 0)).toEqual({ start: 0, end: 4 });
    expect(test.find(text, 1)).toEqual({ start: 8, end: 12 });
    expect(test.find(text, 12)).toBeUndefined();
  });
});

describe('compileSay and createTextTest', () => {
  // The waits use one, `say` and the matchers the other: the same pattern has to mean the same.
  const patterns = [
    ...[
      '',
      ' ',
      'Save',
      'save  AS',
      ' Save ',
      'a.b',
      '(x) [y]',
      '$1^',
      '\\d',
      'größe',
      'İ',
      'ß',
      '😀',
    ],
    ...[
      /save/,
      /Save/i,
      /^save$/m,
      /save/g,
      /Save/y,
      /a.b/s,
      /\p{L}+/u,
      new RegExp('[\\p{L}--[a-z]]', 'v'),
      /(?:)/,
    ],
  ];
  const texts = [
    ...['', ' ', 'Save', 'Saved', 'x\nsave\ny', 'Save   as', 'Save\u00a0As', 'a.b', 'a\nb', 'axb'],
    'gro\u0308ße',
    ...['(X) [Y]', '$1^', '\\d', 'GRÖSSE Größe', 'İstanbul', 'ß', '😀 ok'],
  ];

  it.each([true, false])('agree on strings and regexes (normalize: %s)', (normalize) => {
    for (const pattern of patterns) {
      const say = compileSay(pattern, normalize);
      const wait = createTextTest(pattern, normalize);
      expect(say === undefined, `empty: ${String(pattern)}`).toBe(wait === undefined);
      if (say === undefined || wait === undefined) continue;
      // Twice: neither may keep state between texts.
      for (const text of [...texts, ...texts]) {
        expect(say.test(text), `${String(pattern)} on ${JSON.stringify(text)}`).toBe(wait(text));
      }
    }
  });
});

describe('isSayPattern', () => {
  it('tells one pattern from a list', () => {
    expect(isSayPattern('a')).toBe(true);
    expect(isSayPattern(/a/)).toBe(true);
    expect(isSayPattern({ words: 'a' })).toBe(true);
    expect(isSayPattern(['a'])).toBe(false);
    expect(isSayPattern({ text: 'a' })).toBe(false);
    expect(isSayPattern(null)).toBe(false);
  });
});

describe('describePattern', () => {
  it('quotes a substring and words, and shows a regular expression as written', () => {
    expect(describePattern('Sign "in"')).toBe('"Sign \\"in\\""');
    expect(describePattern(/Sign in/i)).toBe('/Sign in/i');
    expect(describePattern({ words: 'Sign in' })).toBe('words "Sign in"');
  });
});
