import { describe, expect, it } from 'vitest';
import { quietDeadline, quietEnd, type QuietTiming } from './quiet-window.js';

const timing: QuietTiming = { quietFor: 300, firstWithin: 500, timeout: 1000 };
const fromStart: QuietTiming = { ...timing, firstWithin: undefined };

describe('quietDeadline and quietEnd', () => {
  it.each([
    { name: 'no speech yet', last: undefined, deadline: 600, end: 'no-speech' },
    { name: 'quietFor after the last speech', last: 300, deadline: 600, end: 'silent' },
    { name: 'speech from before the start', last: 20, deadline: 400, end: 'silent' },
    { name: 'quiet ending at the timeout', last: 800, deadline: 1100, end: 'silent' },
    { name: 'quiet ending after the timeout', last: 801, deadline: 1100, end: 'timeout' },
    { name: 'speech at the timeout', last: 1100, deadline: 1100, end: 'timeout' },
  ])('with firstWithin: $name', ({ last, deadline, end }) => {
    expect(quietDeadline(100, timing, last)).toBe(deadline);
    expect(quietEnd(100, timing, last)).toBe(end);
  });

  it('without firstWithin, counts the silence from the start', () => {
    expect(quietDeadline(100, fromStart, undefined)).toBe(400);
    expect(quietEnd(100, fromStart, undefined)).toBe('silent');
  });

  it('times out when quietFor is longer than the timeout', () => {
    const long = { ...fromStart, quietFor: 2000 };
    expect(quietDeadline(0, long, undefined)).toBe(1000);
    expect(quietEnd(0, long, undefined)).toBe('timeout');
  });

  it('never waits for the first speech longer than the timeout', () => {
    expect(quietDeadline(0, { ...timing, firstWithin: 5000 }, undefined)).toBe(1000);
  });

  it('has a deadline without a timeout', () => {
    const endless = { ...timing, timeout: Infinity };
    expect(quietDeadline(0, endless, 1e9)).toBe(1e9 + 300);
    expect(quietEnd(0, endless, 1e9)).toBe('silent');
  });
});
