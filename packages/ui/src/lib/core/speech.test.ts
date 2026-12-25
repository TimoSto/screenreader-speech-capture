import { describe, expect, it } from 'vitest';
import {
  canAddMarker,
  canClearSpeech,
  canDeleteSession,
  canPauseLog,
  formatReceivedTime,
  isLiveScope,
  localLogState,
  logHeading,
} from './speech.js';
import { sessionWith } from '../../test/session.js';

const session = (id: number, name: string) => sessionWith({ id, name });

describe('logHeading', () => {
  it('shows the name of a session, then its number', () => {
    expect(logHeading(3, [session(3, 'Checkout flow')])).toBe('Checkout flow #3');
  });

  it('names the speech outside any session', () => {
    expect(logHeading('none', [])).toBe('Records outside sessions');
  });

  it('falls back to the number for a session that is gone', () => {
    expect(logHeading(9, [session(3, 'a')])).toBe('#9');
  });
});

describe('formatReceivedTime', () => {
  it('formats hours, minutes, seconds and milliseconds', () => {
    const iso = new Date(2026, 0, 2, 14, 3, 7, 42).toISOString();
    expect(formatReceivedTime(iso)).toBe('14:03:07.042');
  });

  it('keeps text that is not a date', () => {
    expect(formatReceivedTime('later')).toBe('later');
  });
});

describe('isLiveScope', () => {
  it('is live for the current session and for the speech outside sessions', () => {
    expect(isLiveScope(3, 3)).toBe(true);
    expect(isLiveScope('none', null)).toBe(true);
  });

  it('is not live for an ended session', () => {
    expect(isLiveScope(2, 3)).toBe(false);
    expect(isLiveScope(2, null)).toBe(false);
  });
});

describe('canAddMarker', () => {
  it('is offered in the current session', () => {
    expect(canAddMarker(3, 3)).toBe(true);
  });

  it('is offered outside sessions while no session is current', () => {
    expect(canAddMarker('none', null)).toBe(true);
  });

  it('is not offered outside sessions while a session is current (the marker would land in it)', () => {
    expect(canAddMarker('none', 3)).toBe(false);
  });

  it('is not offered in an ended session', () => {
    expect(canAddMarker(2, 3)).toBe(false);
    expect(canAddMarker(2, null)).toBe(false);
  });
});

describe('canDeleteSession', () => {
  it('is offered for an ended session', () => {
    expect(canDeleteSession(2, 3)).toBe(true);
    expect(canDeleteSession(2, null)).toBe(true);
  });

  it('is not offered for the current session or the speech outside sessions', () => {
    expect(canDeleteSession(3, 3)).toBe(false);
    expect(canDeleteSession('none', null)).toBe(false);
    expect(canDeleteSession('none', 3)).toBe(false);
  });
});

describe('canClearSpeech', () => {
  it('is offered for the current session and the speech outside sessions', () => {
    expect(canClearSpeech(3, 3)).toBe(true);
    expect(canClearSpeech('none', null)).toBe(true);
    expect(canClearSpeech('none', 3)).toBe(true);
  });

  it('is not offered for an ended session', () => {
    expect(canClearSpeech(2, 3)).toBe(false);
    expect(canClearSpeech(2, null)).toBe(false);
  });
});

describe('canPauseLog', () => {
  it('is offered where speech can still arrive', () => {
    expect(canPauseLog(3, 3, 'connecting')).toBe(true);
    expect(canPauseLog('none', 3, 'live')).toBe(true);
  });

  it('is offered in a session that ended while it was shown, not in one read as ended', () => {
    expect(canPauseLog(2, 3, 'live')).toBe(true);
    expect(canPauseLog(2, 3, 'connecting')).toBe(false);
    expect(canPauseLog(2, 3, 'ended')).toBe(false);
  });
});

describe('localLogState', () => {
  it.each(['connecting', 'live', 'reconnecting', 'failed'] as const)(
    'is hidden while %s, unless paused',
    (connection) => {
      expect(localLogState(connection, false)).toBe('hidden');
      expect(localLogState(connection, true)).toBe('paused');
    },
  );

  it('is ended once an ended session was read in full', () => {
    expect(localLogState('ended', false)).toBe('ended');
  });
});
