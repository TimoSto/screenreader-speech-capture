import { describe, expect, it } from 'vitest';
import { start, busyPort, captureLog } from './helpers.js';

describe('a failed start', () => {
  it('is written to the bridge log with its stack, whatever failed', async () => {
    const { lines, sinks } = captureLog();
    const clock = {
      now: (): Date => {
        throw new Error('no time today');
      },
      sleep: () => Promise.resolve(),
    };

    await expect(start({}, { sinks, clock })).rejects.toThrow('no time today');

    const errors = lines.filter((line) => line.includes(' ERROR '));
    expect(errors[0]).toMatch(/^\[bridge\] +\S+ ERROR Error: no time today$/);
    expect(errors.length).toBeGreaterThan(1);
  });

  it('logs a port that is in use once, without a stack', async () => {
    const { lines, sinks } = captureLog();
    const port = await busyPort();
    await expect(start({ http: { port } }, { sinks })).rejects.toThrow('already in use');

    const errors = lines.filter((line) => line.includes(' ERROR '));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(`Cannot listen on 127.0.0.1:${port}`);
  });
});
