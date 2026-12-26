import { describe, expect, it } from 'vitest';
import { spokenIn, type SpeechEntry } from './speech-entry.js';

const entry = (text: string, seq: number): SpeechEntry => ({
  seq,
  kind: 'speech',
  text,
  receivedAt: '2026-01-01T00:00:00.000Z',
  source: 'tcp',
  voice: null,
  connectionId: 1,
  sessionId: null,
  level: 'info',
});

describe('spokenIn', () => {
  it('gives one utterance per entry, without extra whitespace; text and entries stay raw', () => {
    const entries = [' Stop;  unavailable\t4 of 4 ', 'Save, Button'].map(entry);
    expect(spokenIn(entries)).toEqual({
      entries,
      utterances: ['Stop; unavailable 4 of 4', 'Save, Button'],
      text: ' Stop;  unavailable\t4 of 4  Save, Button',
    });
  });

  it('keeps an empty entry as an empty utterance, so both lists line up', () => {
    expect(spokenIn([entry('', 1)])).toMatchObject({ utterances: [''], text: '' });
    expect(spokenIn([])).toEqual({ entries: [], utterances: [], text: '' });
  });
});
