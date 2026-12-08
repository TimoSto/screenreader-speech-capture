import { describe, expect, it } from 'vitest';
import { yieldEvery } from './yield-every.js';

describe('yieldEvery', () => {
  it('yields on every n-th call only', async () => {
    const pace = yieldEvery(3);
    const calls = Array.from({ length: 6 }, () => pace());
    expect(calls.map((call) => call !== undefined)).toEqual([
      false,
      false,
      true,
      false,
      false,
      true,
    ]);
    await Promise.all(calls.filter((call) => call !== undefined));
  });

  it('lets queued work run before it settles', async () => {
    const pace = yieldEvery(1);
    let ran = false;
    setImmediate(() => (ran = true));
    await pace();
    expect(ran).toBe(true);
  });
});
