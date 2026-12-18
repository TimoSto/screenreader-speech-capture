import { describe, expect, it } from 'vitest';
import { FakeClock } from './fakes.js';

describe('FakeClock', () => {
  it('rejects a sleep aborted right after the call, as the Clock port promises', async () => {
    const controller = new AbortController();
    const sleep = new FakeClock().sleep(1000, controller.signal);
    controller.abort(new Error('stopped'));
    await expect(sleep).rejects.toBe(controller.signal.reason);
  });
});
