import { describe, expect, it } from 'vitest';
import { MemoryConfigStore } from './fakes.js';
import { api, busyPort, captureLog, json, start } from './helpers.js';

describe('a failed start', () => {
  it('is written to the bridge log with its stack, whatever failed', async () => {
    const { lines, sinks } = captureLog();
    const clock = {
      now: (): Date => {
        throw new Error('no time today');
      },
      monotonic: () => 0,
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

describe('a saved host that cannot be bound', () => {
  it('falls back to the default for this run, warns, and leaves the file as it is', async () => {
    const { lines, sinks } = captureLog();
    const store = new MemoryConfigStore({ tcp: { host: '203.0.113.9' } });
    const bridge = await start({}, { store, sinks });

    const warnings = lines.filter((line) => line.includes(' WARN '));
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('saved tcp.host "203.0.113.9" cannot be used');
    const config = await json<{ tcp: { host: string } }>(await fetch(api(bridge, '/config')));
    expect(config.tcp.host).toBe('127.0.0.1');
    const next = await json<{ tcp: { host: string } }>(
      await fetch(api(bridge, '/config?view=saved')),
    );
    expect(next.tcp.host).toBe('203.0.113.9');
    expect(store.saved).toBeUndefined();
  });

  it('still fails the start if a flag sets it', async () => {
    const store = new MemoryConfigStore();
    await expect(start({ tcp: { host: '203.0.113.9' } }, { store })).rejects.toThrow(
      'Cannot listen on 203.0.113.9',
    );
  });
});
