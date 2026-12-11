import { expect as playwrightExpect } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import type { InputRecording } from '../../../application/ports/in/native-input.js';
import type { SpeechEntry } from '../../../domain/speech-entry.js';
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
  entries: texts.map(entry),
  text: texts.join(' '),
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
