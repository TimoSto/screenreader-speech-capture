import { describe, expect, it } from 'vitest';
import type { SessionDto } from '@screenreader-speech-capture/shared';
import {
  describeSession,
  formatDuration,
  hasSpeech,
  parseScope,
  scopeAfterDelete,
  selectedScope,
} from './sessions.js';
import { sessionWith } from '../../test/session.js';

const session = (patch: Partial<SessionDto> = {}): SessionDto =>
  sessionWith({ id: 7, name: 'checkout test', run: 'nightly-42', entries: 3, ...patch });

describe('formatDuration', () => {
  it.each([
    [0, '0 s'],
    [4_999, '4 s'],
    [192_000, '3 min 12 s'],
    [3_900_000, '1 h 05 min'],
    [-5_000, '0 s'],
  ])('%i ms is %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
});

describe('describeSession', () => {
  it('measures a live session up to now', () => {
    const meta = describeSession(session(), Date.parse('2026-11-12T09:00:12.000Z'));
    expect(meta).toMatchObject({
      id: '#7',
      run: 'nightly-42',
      duration: '12 s',
      entries: '3 entries',
    });
    // The id is long: it comes last, after what tells sessions apart.
    expect(meta.spoken).toBe('live, run nightly-42, Session 7');
  });

  // A screen reader reads a focused row again when its name changes.
  it('says the same about a live session while it runs on', () => {
    const early = describeSession(session(), Date.parse('2026-11-12T09:00:12.000Z'));
    const late = describeSession(session({ entries: 90 }), Date.parse('2026-11-12T09:05:00.000Z'));
    expect(late.duration).not.toBe(early.duration);
    expect(late.entries).not.toBe(early.entries);
    expect(late.spoken).toBe(early.spoken);
  });

  it('says that a session with an error marker failed, before what is not news', () => {
    const ended = describeSession(
      session({ errorMarkers: 2, endedAt: '2026-11-12T09:00:03.000Z' }),
      Date.parse('2026-11-12T10:00:00.000Z'),
    );
    expect(ended.failed).toBe(true);
    expect(ended.spoken).toBe('failed, run nightly-42, 3 s, 3 entries, Session 7');
    const live = describeSession(session({ errorMarkers: 1 }), Date.parse('2026-11-12T09:00:12Z'));
    expect(live.spoken).toBe('live, failed, run nightly-42, Session 7');
    expect(describeSession(session(), 0).failed).toBe(false);
  });

  it('gives the visible line in full, leaving out what the row does not show', () => {
    const now = Date.parse('2026-11-12T09:00:12.000Z');
    const plain = describeSession(session({ run: null, entries: 1 }), now);
    expect(plain.line).toBe('12 s · 1 entry · #7');
    const failed = describeSession(session({ run: 'nightly-42', errorMarkers: 1 }), now);
    expect(failed.line).toBe('failed · nightly-42 · 12 s · 3 entries · #7');
  });

  it('measures an ended session up to its end and leaves out a missing run', () => {
    const meta = describeSession(
      session({ run: null, entries: 1, endedAt: '2026-11-12T09:03:12.000Z' }),
      Date.parse('2026-11-12T10:00:00.000Z'),
    );
    expect(meta.duration).toBe('3 min 12 s');
    expect(meta.entries).toBe('1 entry');
    expect(meta.spoken).toBe('3 min 12 s, 1 entry, Session 7');
  });
});

describe('parseScope', () => {
  it('reads a session id or none', () => {
    expect(parseScope('7')).toBe(7);
    expect(parseScope('none')).toBe('none');
  });

  it('refuses anything else', () => {
    for (const value of [
      '',
      '0',
      '007',
      '-1',
      '1.5',
      '1e3',
      ' 7',
      'abc',
      'None',
      '9007199254740993',
    ]) {
      expect(parseScope(value), value).toBeNull();
    }
  });
});

describe('selectedScope', () => {
  const sessions = [session({ id: 7 }), session({ id: 6, endedAt: '2026-11-12T09:01:00.000Z' })];

  it('takes the requested session if it exists', () => {
    expect(selectedScope('6', sessions, 7)).toBe(6);
  });

  it('follows the current session without a request, or with one that is gone or invalid', () => {
    expect(selectedScope(null, sessions, 7)).toBe(7);
    expect(selectedScope('99', sessions, 7)).toBe(7);
    expect(selectedScope('abc', sessions, 7)).toBe(7);
  });

  it('selects the speech outside sessions when asked, also while a session is current', () => {
    expect(selectedScope('none', sessions, 7)).toBe('none');
  });

  it('falls back to the speech outside sessions when no session is current', () => {
    expect(selectedScope(null, sessions, null)).toBe('none');
    expect(selectedScope('99', sessions, null)).toBe('none');
  });
});

describe('scopeAfterDelete', () => {
  const sessions = [session({ id: 3 }), session({ id: 2 }), session({ id: 1 })];

  it('moves to the next older session', () => {
    expect(scopeAfterDelete(2, sessions)).toBe(1);
    expect(scopeAfterDelete(3, sessions)).toBe(2);
  });

  it('moves to the next newer one when it was the oldest', () => {
    expect(scopeAfterDelete(1, sessions)).toBe(2);
  });

  it('has none left when it was the only one, or is not in the list', () => {
    expect(scopeAfterDelete(1, [session({ id: 1 })])).toBeNull();
    expect(scopeAfterDelete(9, sessions)).toBeNull();
  });
});

describe('hasSpeech', () => {
  it('is false without entries in sessions or outside them', () => {
    expect(hasSpeech([], 0)).toBe(false);
    expect(hasSpeech([session({ entries: 0 })], 0)).toBe(false);
  });

  it('is true with entries outside sessions only', () => {
    expect(hasSpeech([], 2)).toBe(true);
  });

  it('is true with entries in a session only', () => {
    expect(hasSpeech([session({ entries: 0 }), session({ id: 8, entries: 1 })], 0)).toBe(true);
  });
});
