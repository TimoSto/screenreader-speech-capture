import { expect as playwrightExpect } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import type { InputRecording } from '../../../application/ports/in/native-input.js';
import { TRUNCATED_HINT } from '../../../domain/errors.js';
import { spokenIn, type SpeechEntry } from '../../../domain/speech-entry.js';
import { describeKeys, rememberSaid, speechMatchers } from './matchers.js';

const speechExpect = playwrightExpect.extend(speechMatchers);

let seq = 0;
const entry = (text: string): SpeechEntry => ({
  seq: ++seq,
  kind: 'speech',
  text,
  receivedAt: '2026-01-01T00:00:00.000Z',
  source: 'tcp',
  voice: null,
  connectionId: 1,
  sessionId: null,
  level: 'info',
});

const said = (...texts: string[]): InputRecording => ({
  status: texts.length === 0 ? 'no-speech' : 'silent',
  ...spokenIn(texts.map(entry)),
  truncated: false,
  startSeq: 0,
});

/** The message `run` failed with. */
function failure(run: () => void): string {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('the assertion passed');
}

describe('speech matchers in expect', () => {
  it('pass, and fail with .not', () => {
    const recording = said('Save, button');
    speechExpect(recording).toSay({ words: 'Save' });
    speechExpect(recording).not.toSay(['Cancel', /unavailable/]);
    speechExpect([recording, said('Cancel')]).toSayInOrder(['Save', 'Cancel']);
    speechExpect(recording).toSay('button', { times: 1 });
    expect(failure(() => speechExpect(recording).not.toSay('Save'))).toContain(
      'expect(said).not.toSay: said "Save"',
    );
  });

  it('counts equivalent spellings and finds the next word after a change in length', () => {
    const recording = said('Gro\u0308ße İstanbul Größe');
    speechExpect(recording).toSay('Gro\u0308ße', { times: 2 });
    speechExpect(recording).toSayInOrder([{ words: 'Größe' }, { words: 'İstanbul' }, 'Größe']);
  });

  it('fails .not even when the spellings differ or a letter lowercases to two characters', () => {
    const recording = said('İstanbul Größe');
    for (const pattern of [{ words: 'İstanbul' }, 'Gro\u0308ße', { words: 'Gro\u0308ße' }]) {
      expect(failure(() => speechExpect(recording).not.toSay(pattern))).toContain(
        'expect(said).not.toSay',
      );
    }
  });

  it('fail on truncated speech with and without .not, unless it already said it', () => {
    const recording = { ...said('Save, button'), truncated: true };
    const checks: [() => void, boolean][] = [
      [() => speechExpect(recording).not.toSay('Error'), false],
      [() => speechExpect(recording).not.toSayInOrder(['button', 'Save']), false],
      [() => speechExpect(recording).toSay('button', { times: 1 }), false],
      [() => speechExpect(recording).not.toSay('button', { times: 2 }), false],
      [
        () =>
          playwrightExpect({ r: recording }).toEqual({
            r: (speechExpect.not as unknown as { toSay(p: string): unknown }).toSay('Error'),
          }),
        false,
      ],
      [() => speechExpect(recording).toSay('button'), true],
      [() => speechExpect(recording).toSayInOrder(['Save', 'button']), true],
    ];
    for (const [check, passes] of checks) {
      if (passes) check();
      else expect(failure(check)).not.toBe('');
    }
    expect(failure(() => speechExpect(recording).not.toSay('Error'))).toContain(TRUNCATED_HINT);
  });

  it('name the keys and how long the recording waited', () => {
    const recording = said();
    rememberSaid(recording, `pressed ${describeKeys('Tab')}`, undefined);
    expect(failure(() => speechExpect(recording).toSay('Save'))).toContain(
      'expect(said).toSay: pressed `Tab` said nothing within 2000 ms',
    );
    const other = said();
    rememberSaid(other, `pressed ${describeKeys(['h', 'h'])}`, 500);
    expect(failure(() => speechExpect(other).toSayInOrder(['a']))).toContain(
      'pressed `h`, `h` said nothing within 500 ms',
    );
  });
});
