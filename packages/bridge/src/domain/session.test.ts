import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import { describe, expect, it } from 'vitest';
import { sessionLabel, summarize, type Session } from './session.js';

const session = (endedAt: Date | null): Session => ({
  id: 1,
  name: 'a',
  run: null,
  client: null,
  startedAt: new Date(0),
  endedAt,
  startSeq: 0,
});

describe('summarize', () => {
  it('adds what the buffer holds of the session', () => {
    expect(
      summarize(session(null), { firstSeq: 2, lastSeq: 5, entries: 4, errorMarkers: 1 }),
    ).toEqual({
      ...session(null),
      firstSeq: 2,
      lastSeq: 5,
      entries: 4,
      errorMarkers: 1,
    });
  });
});

describe('sessionLabel', () => {
  it('trims the value', () => {
    expect(sessionLabel('name', '  checkout ')).toBe('checkout');
  });

  it('rejects an empty value, naming the field', () => {
    expect(() => sessionLabel('run', '   ')).toThrow('run: must not be empty');
  });

  it('accepts the maximum length and rejects one more', () => {
    expect(sessionLabel('name', 'x'.repeat(API_LIMITS.sessionLabelLength))).toHaveLength(
      API_LIMITS.sessionLabelLength,
    );
    expect(() => sessionLabel('name', 'x'.repeat(API_LIMITS.sessionLabelLength + 1))).toThrow(
      `name: must be at most ${API_LIMITS.sessionLabelLength} characters`,
    );
  });
});
