import { describe, expect, it } from 'vitest';
import { pageLoadTimes, withRecordDefaults } from './record-defaults.js';

describe('withRecordDefaults', () => {
  it('fills in what the call leaves out', () => {
    expect(withRecordDefaults({ quietFor: 800 }, { firstWithin: 5000, quietFor: 1500 })).toEqual({
      quietFor: 800,
      firstWithin: 5000,
    });
  });

  it('takes undefined in the call as not set', () => {
    expect(withRecordDefaults({ quietFor: undefined }, { quietFor: 1500 })).toEqual({
      quietFor: 1500,
    });
  });

  it('keeps the other options of the call', () => {
    const signal = new AbortController().signal;
    expect(withRecordDefaults({ signal, mark: false }, { settle: 200 })).toEqual({
      signal,
      mark: false,
      settle: 200,
    });
  });
});

describe('pageLoadTimes', () => {
  it('waits longer for JAWS, past its second page summary', () => {
    expect(pageLoadTimes('nvda')).toEqual({ firstWithin: 5000, quietFor: 3000, timeout: 45_000 });
    expect(pageLoadTimes('jaws')).toEqual({ firstWithin: 5000, quietFor: 4500, timeout: 45_000 });
  });
});
