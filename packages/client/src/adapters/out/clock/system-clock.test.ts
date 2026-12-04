import type * as timers from 'node:timers/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { describe, expect, it, vi } from 'vitest';
import { SystemClock } from './system-clock.js';

/** The real timer, unless a test says otherwise. */
const timer = vi.hoisted(() => vi.fn());
vi.mock('node:timers/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof timers>();
  timer.mockImplementation(actual.setTimeout);
  return { ...actual, setTimeout: timer };
});

const MAX_TIMER_MS = 2 ** 31 - 1;

describe('SystemClock', () => {
  it('sleeps at least the given time on a monotonic clock', async () => {
    const clock = new SystemClock();
    const start = clock.now();
    await clock.sleep(20);
    expect(clock.now() - start).toBeGreaterThanOrEqual(19);
  });

  it('stops sleeping when the signal aborts, with its reason', async () => {
    const controller = new AbortController();
    const sleeping = new SystemClock().sleep(60_000, controller.signal);
    const reason = new Error('gave up');
    controller.abort(reason);
    await expect(sleeping).rejects.toBe(reason);
  });

  it('does not sleep for a signal that has aborted', async () => {
    const reason = new Error('gave up before');
    await expect(new SystemClock().sleep(60_000, AbortSignal.abort(reason))).rejects.toBe(reason);
  });

  it.each([3_000_000_000, Infinity])(
    'keeps sleeping for %s ms, more than one timer takes',
    async (ms) => {
      const controller = new AbortController();
      let done = false;
      const sleeping = new SystemClock().sleep(ms, controller.signal).then(() => (done = true));
      await wait(20);
      expect(done).toBe(false);
      const reason = new Error('gave up');
      controller.abort(reason);
      await expect(sleeping).rejects.toBe(reason);
    },
  );

  it('splits a long sleep into timers that add up to it', async () => {
    timer.mockClear();
    timer.mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined);
    await new SystemClock().sleep(MAX_TIMER_MS + 5);
    expect(timer.mock.calls.map(([ms]) => ms as number)).toEqual([MAX_TIMER_MS, 5]);
  });
});
