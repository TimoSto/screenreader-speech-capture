import { describe, expect, it } from 'vitest';
import { TRUNCATED_HINT } from './errors.js';
import {
  checkSay,
  checkSayInOrder,
  UTTERANCES_IN_MESSAGE,
  type SaidContext,
  type SaidText,
} from './said.js';

let seq = 10;
const entry = (text: string, kind: 'speech' | 'marker' = 'speech') => ({ seq: ++seq, kind, text });

const recording = (...texts: string[]): SaidText => {
  const entries = texts.map((text) => entry(text));
  return {
    text: texts.join(' '),
    entries,
    status: texts.length === 0 ? 'no-speech' : 'silent',
  };
};

const pos = { isNot: false };
const neg = { isNot: true };

describe('checkSay', () => {
  it('passes when every pattern is said, case and whitespace ignored', () => {
    const said = recording('Save  speech capture settings', 'button');
    expect(
      checkSay(said, [{ words: 'save speech capture settings' }, 'BUTTON', /butt/], pos).pass,
    ).toBe(true);
    expect(checkSay(said, { words: 'Save' }, pos).pass).toBe(true);
  });

  it('names the missing patterns and lists each utterance', () => {
    seq = 10;
    const said = recording('Listening', 'button');
    const check = checkSay(said, [{ words: 'Listen' }, 'button'], pos);
    expect(check.pass).toBe(false);
    expect(check.message).toBe(
      [
        'expect(said).toSay: did not say words "Listen"',
        'Expected: words "Listen", "button"',
        'Said (status: silent):',
        '  #11 Listening',
        '  #12 button',
      ].join('\n'),
    );
  });

  it('says plainly that nothing was said, with the action and how long it waited', () => {
    const said = recording();
    const contextOf = (): SaidContext => ({ action: 'pressed `Tab`', firstWithin: 2000 });
    expect(checkSay(said, { words: 'Save' }, { ...pos, contextOf }).message).toBe(
      [
        'expect(said).toSay: pressed `Tab` said nothing within 2000 ms',
        'Expected: words "Save"',
        'Said after pressed `Tab` (status: no-speech):',
        '  (nothing)',
      ].join('\n'),
    );
    expect(checkSay({ text: '' }, 'Save', pos).message).toBe(
      [
        'expect(said).toSay: the recording said nothing',
        'Expected: "Save"',
        'Said:',
        '  (nothing)',
      ].join('\n'),
    );
  });

  it('with .not, passes only when none of the patterns is said', () => {
    seq = 10;
    const said = recording('Send Insert+T', 'button', 'unavailable');
    expect(checkSay(said, ['Listen', /cancel/], neg).pass).toBe(false);
    const check = checkSay(said, ['Listen', /unavailable/], neg);
    expect(check.pass).toBe(true);
    expect(check.message).toBe(
      [
        'expect(said).not.toSay: said /unavailable/',
        'Expected none of: "Listen", /unavailable/',
        'Said (status: silent):',
        '  #11 Send Insert+T',
        '  #12 button',
        '  #13 unavailable',
      ].join('\n'),
    );
  });

  it('joins the texts of several steps, with each step and its focus in the message', () => {
    seq = 10;
    const steps: SaidText[] = [
      { ...recording('Home', 'link'), focused: { role: 'link', name: 'Home' } },
      { text: 'Settings link' },
    ];
    expect(checkSay(steps, { words: 'link Settings' }, pos).pass).toBe(true);
    const contexts = new Map<SaidText, SaidContext>([[steps[0]!, { action: 'press 1 of `Tab`' }]]);
    const check = checkSay(
      steps,
      { words: 'Setup' },
      { ...pos, contextOf: (s) => contexts.get(s) },
    );
    expect(check.message).toBe(
      [
        'expect(said).toSay: did not say words "Setup"',
        'Said in 2 steps:',
        '  1 press 1 of `Tab` (status: silent, focus: link "Home")',
        '    #11 Home',
        '    #12 link',
        '  2',
        '    "Settings link"',
      ].join('\n'),
    );
  });

  it('counts a pattern with times', () => {
    seq = 10;
    const said = recording('Seq, column header', 'Seq 12', 'Sequence');
    expect(checkSay(said, { words: 'Seq' }, { ...pos, times: 2 }).pass).toBe(true);
    const check = checkSay(said, { words: 'Seq' }, { ...pos, times: 1 });
    expect(check.pass).toBe(false);
    expect(check.message.split('\n')[0]).toBe(
      'expect(said).toSay: words "Seq" was said 2 times, expected once',
    );
    expect(checkSay(said, { words: 'Seq' }, { ...neg, times: 2 }).message.split('\n')[0]).toBe(
      'expect(said).not.toSay: words "Seq" was said 2 times, expected another count',
    );
    expect(checkSay(said, 'Warning', { ...pos, times: 0 }).pass).toBe(true);
  });

  it('rejects times with several patterns or a bad count', () => {
    const said = recording('a');
    expect(() => checkSay(said, ['a', 'b'], { ...pos, times: 1 })).toThrow(TypeError);
    expect(() => checkSay(said, 'a', { ...pos, times: -1 })).toThrow(RangeError);
    expect(() => checkSay(said, 'a', { ...pos, times: 1.5 })).toThrow(RangeError);
  });

  it('rejects what is no recording, and empty or no patterns', () => {
    expect(() => checkSay('Save', 'Save', pos)).toThrow(
      'expect(said).toSay: expected a recording, a walk step or a list of them (with a text), got "Save"',
    );
    expect(() => checkSay([{ text: 'a' }, null], 'a', pos)).toThrow(TypeError);
    expect(() => checkSay(recording('a'), [], pos)).toThrow('expected at least one pattern');
    expect(() => checkSay(recording('a'), '', pos)).toThrow(TypeError);
    expect(() => checkSay(recording('a'), { words: ' ' }, pos)).toThrow(TypeError);
    expect(() => checkSay(recording('a'), [1] as never, pos)).toThrow(TypeError);
  });

  it('lists utterances without a seq by their text', () => {
    const lines = checkSay({ text: 'a b', entries: [{ text: 'a' }, { text: 'b' }] }, 'c', pos);
    expect(lines.message.split('\n').slice(2)).toEqual(['  a', '  b']);
  });

  it('marks markers and cuts a long list of utterances', () => {
    seq = 10;
    const said: SaidText = {
      text: 'x',
      entries: [
        entry('Test failed', 'marker'),
        ...Array.from({ length: UTTERANCES_IN_MESSAGE }, () => entry('x')),
      ],
    };
    const lines = checkSay(said, 'y', pos).message.split('\n');
    expect(lines[2]).toBe('  #11 [marker] Test failed');
    expect(lines.at(-1)).toBe('  … 1 more');
    expect(lines).toHaveLength(3 + UTTERANCES_IN_MESSAGE);
  });
});

describe('checkSayInOrder', () => {
  const said = recording('Marker: step 1', 'the first step speaks', 'Marker: step 2', 'the second');

  it('passes when each pattern follows the one before', () => {
    expect(
      checkSayInOrder(
        said,
        ['Marker: step 1', 'the first step speaks', { words: 'Marker: step 2' }],
        pos,
      ).pass,
    ).toBe(true);
    // The same text twice needs two matches.
    expect(checkSayInOrder(said, [/marker/, /marker/], pos).pass).toBe(true);
    expect(checkSayInOrder(said, [/marker/, /marker/, /marker/], pos).pass).toBe(false);
  });

  it('names the pattern that is not said after the one before', () => {
    seq = 10;
    const check = checkSayInOrder(recording('b', 'a'), ['a', 'b'], pos);
    expect(check.message).toBe(
      [
        'expect(said).toSayInOrder: did not say "b" after "a" (only before it)',
        'Expected in order: "a", "b"',
        'Said (status: silent):',
        '  #11 b',
        '  #12 a',
      ].join('\n'),
    );
    expect(checkSayInOrder(recording('a'), ['a', 'c'], pos).message.split('\n')[0]).toBe(
      'expect(said).toSayInOrder: did not say "c" after "a"',
    );
    expect(checkSayInOrder(recording('a'), ['c', 'a'], pos).message.split('\n')[0]).toBe(
      'expect(said).toSayInOrder: did not say "c"',
    );
  });

  it('with .not, fails when the patterns come in that order', () => {
    const check = checkSayInOrder(said, ['step 1', 'step 2'], neg);
    expect(check.pass).toBe(true);
    expect(check.message.split('\n')[0]).toBe(
      'expect(said).not.toSayInOrder: said "step 1", "step 2" in this order',
    );
    expect(checkSayInOrder(said, ['step 2', 'step 1'], neg).pass).toBe(false);
  });

  it('spans steps', () => {
    expect(checkSayInOrder([recording('a'), recording('b')], ['a', 'b'], pos).pass).toBe(true);
  });

  it('takes only a list', () => {
    expect(() => checkSayInOrder(said, 'a' as never, pos)).toThrow(TypeError);
  });
});

describe('on truncated speech', () => {
  const gap = (...texts: string[]): SaidText => ({ ...recording(...texts), truncated: true });
  const order = (said: SaidText | SaidText[], say: string[], options: { isNot: boolean }) =>
    checkSayInOrder(said, say, options);

  // `expect` fails when `pass === isNot`.
  it.each([
    ['toSay, said', checkSay(gap('Save', 'button'), 'Save', pos), true],
    ['toSay, one of two missing', checkSay(gap('Save'), ['Save', 'button'], pos), false],
    ['not.toSay, not heard', checkSay(gap('Save'), 'Error', neg), true],
    ['not.toSay, nothing heard', checkSay(gap(), 'Error', neg), true],
    ['not.toSay, heard', checkSay(gap('Error'), 'Error', neg), true],
    ['not.toSay, the gap in another step', checkSay([recording('a'), gap('b')], 'c', neg), true],
    ['times met', checkSay(gap('a'), 'a', { ...pos, times: 1 }), false],
    ['times 0 met', checkSay(gap('a'), 'b', { ...pos, times: 0 }), false],
    ['times not reached', checkSay(gap('a'), 'a', { ...pos, times: 2 }), false],
    ['times exceeded', checkSay(gap('a a'), 'a', { ...pos, times: 1 }), false],
    ['not times, not reached', checkSay(gap('a'), 'a', { ...neg, times: 2 }), true],
    ['not times, met', checkSay(gap('a'), 'a', { ...neg, times: 1 }), true],
    ['not times, exceeded: settled', checkSay(gap('a a'), 'a', { ...neg, times: 1 }), false],
    ['toSayInOrder, said', order(gap('a', 'b'), ['a', 'b'], pos), true],
    ['toSayInOrder, missing', order(gap('a'), ['a', 'b'], pos), false],
    ['not.toSayInOrder, not heard', order(gap('b', 'a'), ['a', 'b'], neg), true],
    ['not.toSayInOrder, heard', order(gap('a', 'b'), ['a', 'b'], neg), true],
  ])('%s', (_case, check, pass) => {
    expect(check.pass).toBe(pass);
  });

  it.each([
    [checkSay(gap('a'), ['b', 'c'], neg), `.not.toSay: can't tell whether it said "b", "c"`],
    [checkSay(gap('a'), 'b', pos), '.toSay: did not say "b"'],
    [checkSay(gap(), 'b', pos), '.toSay: the recording said nothing'],
    [
      checkSay(gap('a'), 'a', { ...pos, times: 1 }),
      '.toSay: "a" was said at least once, expected once',
    ],
    [
      checkSay(gap('a'), 'a', { ...neg, times: 2 }),
      '.not.toSay: "a" was said at least once, expected another count',
    ],
    [
      checkSay(gap('a'), 'b', { ...pos, times: 0 }),
      `.toSay: can't tell how often it said "b", expected 0 times`,
    ],
    [order(gap('a'), ['a', 'b'], pos), '.toSayInOrder: did not say "b" after "a"'],
    [
      order(gap('a'), ['a', 'b'], neg),
      `.not.toSayInOrder: can't tell whether it said "a", "b" in this order`,
    ],
  ])('names the gap on the first line: %#', (check, head) => {
    expect(check.message.split('\n')[0]).toBe(`expect(said)${head}; ${TRUNCATED_HINT}`);
    expect(check.message).toContain(', incomplete)');
  });

  it('marks the incomplete step, also where the gap changes nothing', () => {
    const { message } = checkSay([{ text: 'Error' }, { text: 'a', truncated: true }], 'Error', neg);
    expect(message.split('\n')).toEqual([
      'expect(said).not.toSay: said "Error"',
      'Said in 2 steps:',
      '  1',
      '    "Error"',
      '  2 (incomplete)',
      '    "a"',
    ]);
  });
});
