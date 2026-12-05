import { describe, expect, it } from 'vitest';
import { eventually } from './helpers.js';

describe('eventually', () => {
  it('resolves with the first value that is ok', async () => {
    let reads = 0;
    await expect(
      eventually(
        () => ++reads,
        (value) => value === 3,
      ),
    ).resolves.toBe(3);
  });

  it('fails after the timeout, naming the last value', async () => {
    await expect(
      eventually(
        () => ({ state: 'starting' }),
        () => false,
        20,
      ),
    ).rejects.toThrow("eventually: not met within 20 ms, last value: { state: 'starting' }");
  });
});
