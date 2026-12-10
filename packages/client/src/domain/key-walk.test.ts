import { describe, expect, it } from 'vitest';
import { KeyWalkError, SEEN_IN_MESSAGE, SpeechTimeoutError } from './errors.js';
import {
  checkWalkMax,
  describeFocused,
  describePattern,
  missingSay,
  sayTests,
  walkEndTest,
  type WalkStep,
} from './key-walk.js';
import type { SpeechEntry } from './speech-entry.js';

const entry = (seq: number, text: string): SpeechEntry => ({
  seq,
  kind: 'speech',
  text,
  receivedAt: '2026-01-01T00:00:00.000Z',
  source: 'tcp',
  voice: null,
  connectionId: 1,
  sessionId: null,
});

const step = (text: string, focused?: WalkStep['focused']): WalkStep => ({
  text,
  entries: [entry(1, text)],
  truncated: false,
  startSeq: 0,
  ...(focused === undefined ? {} : { focused }),
});

describe('checkWalkMax', () => {
  it('accepts an integer of at least 1', () => {
    expect(() => checkWalkMax(1)).not.toThrow();
    expect(() => checkWalkMax(30)).not.toThrow();
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('rejects %s', (max) => {
    expect(() => checkWalkMax(max)).toThrow(RangeError);
  });
});

describe('walkEndTest', () => {
  it('matches the whole text of a step, so a pattern spans its utterances', () => {
    expect(walkEndTest(/Sign in/)('Sign in button')).toBe(true);
    expect(walkEndTest('in button')('Sign in button')).toBe(true);
    expect(walkEndTest(/sign in/)('Sign in')).toBe(false);
  });

  it('keeps no state between steps, even with g or y', () => {
    for (const until of [/Sign/g, /Sign/y]) {
      const test = walkEndTest(until);
      expect([test('Sign in'), test('Sign in'), test('Sign in')]).toEqual([true, true, true]);
    }
  });

  it('rejects an empty substring', () => {
    expect(() => walkEndTest('')).toThrow(TypeError);
  });
});

describe('sayTests and missingSay', () => {
  it('lists the patterns a text misses, in their order, ignoring case and extra whitespace', () => {
    const tests = sayTests([/sign in/, 'BUTTON', /Help/, 'in  but']);
    expect(missingSay(tests, 'Sign in   button')).toEqual([/Help/]);
  });

  it('takes one pattern, and none for null', () => {
    expect(missingSay(sayTests('Email'), 'email, edit')).toEqual([]);
    expect(missingSay(sayTests(/Phone/g), 'Email')).toEqual([/Phone/g]);
    expect(sayTests(null)).toEqual([]);
  });

  it('rejects an empty substring', () => {
    expect(() => sayTests(['a', ' '])).toThrow(TypeError);
  });
});

describe('describePattern', () => {
  it('quotes a substring and shows a regular expression as written', () => {
    expect(describePattern('Sign "in"')).toBe('"Sign \\"in\\""');
    expect(describePattern(/Sign in/i)).toBe('/Sign in/i');
  });
});

describe('describeFocused', () => {
  it('names the role, and the name in quotes when there is one', () => {
    expect(describeFocused({ role: 'textbox', name: 'Email' })).toBe('textbox "Email"');
    expect(describeFocused({ role: 'generic', name: '' })).toBe('generic');
    expect(describeFocused({ role: 'button', name: 'Say "hi"' })).toBe('button "Say \\"hi\\""');
  });

  it('cuts a long name', () => {
    const shown = describeFocused({ role: 'link', name: 'x'.repeat(300) });
    expect(shown).toBe(`link "${'x'.repeat(79)}…"`);
  });
});

describe('KeyWalkError', () => {
  const steps = [
    step('Email, edit, blank', { role: 'textbox', name: 'Email' }),
    step('Password, edit'),
  ];

  it('lists the steps and the press that said nothing', () => {
    const error = new KeyWalkError({
      failure: 'silent',
      key: 'Tab',
      max: 5,
      steps,
      focused: { role: 'generic', name: '' },
    });
    expect(error.message).toBe(
      [
        'Walk with Tab stopped at press 3 of at most 5: it said nothing.',
        'Steps (2):',
        '  1 "Email, edit, blank" (focus: textbox "Email")',
        '  2 "Password, edit"',
        '  3 (no speech) (focus: generic)',
      ].join('\n'),
    );
    expect(error.reason).toBe('Walk with Tab stopped at press 3 of at most 5: it said nothing');
    expect(error).toMatchObject({ name: 'KeyWalkError', failure: 'silent', key: 'Tab', press: 3 });
    expect(error.steps).toEqual(steps);
    expect(error.entries).toEqual([]);
    expect(error.focused).toEqual({ role: 'generic', name: '' });
    expect('cause' in error).toBe(false);
  });

  it('shows the speech that did not pause, with the timeout as reason and cause', () => {
    const entries = [entry(7, 'Loading'), entry(8, 'Loading "more"')];
    const cause = new SpeechTimeoutError(
      'Speech did not pause for 500 ms within 10000 ms',
      entries,
    );
    const error = new KeyWalkError({
      failure: 'timeout',
      key: 'Shift+Tab',
      max: 3,
      steps: [],
      entries,
      cause,
    });
    expect(error.message).toBe(
      [
        'Walk with Shift+Tab stopped at press 1 of at most 3: Speech did not pause for 500 ms within 10000 ms.',
        'Steps (0):',
        '  1 "Loading Loading \\"more\\"" (did not pause)',
      ].join('\n'),
    );
    expect(error.entries).toBe(entries);
    expect(error.cause).toBe(cause);
  });

  it('names the error of a press that failed', () => {
    const cause = new Error('Window not allowed');
    const error = new KeyWalkError({ failure: 'failed', key: 'Tab', max: 3, steps, cause });
    expect(error.reason).toBe('Walk with Tab stopped at press 3 of at most 3: Window not allowed');
    expect(error.message.split('\n').at(-1)).toBe('  3 (failed)');
    expect(error.cause).toBe(cause);
  });

  it('says that the end was not reached, after all steps', () => {
    const error = new KeyWalkError({
      failure: 'end-not-reached',
      key: 'Tab',
      max: 2,
      steps,
      until: /Sign in/,
    });
    expect(error.message).toBe(
      [
        'Walk with Tab did not reach /Sign in/ within 2 presses.',
        'Steps (2):',
        '  1 "Email, edit, blank" (focus: textbox "Email")',
        '  2 "Password, edit"',
      ].join('\n'),
    );
    expect(error.press).toBe(2);
  });

  it(`shows the last ${SEEN_IN_MESSAGE} presses with their own numbers`, () => {
    const many = Array.from({ length: 30 }, (_, i) => step(`stop ${i + 1}`));
    const error = new KeyWalkError({ failure: 'silent', key: 'Tab', max: 40, steps: many });
    const lines = error.message.split('\n');
    expect(lines[1]).toBe('Steps (30):');
    expect(lines[2]).toBe(`  … ${31 - SEEN_IN_MESSAGE} earlier (in error.steps)`);
    expect(lines[3]).toBe(`  ${32 - SEEN_IN_MESSAGE} "stop ${32 - SEEN_IN_MESSAGE}"`);
    expect(lines.at(-1)).toBe('  31 (no speech)');
    expect(lines).toHaveLength(SEEN_IN_MESSAGE + 3);
    expect(error.steps).toHaveLength(30);
  });
});
