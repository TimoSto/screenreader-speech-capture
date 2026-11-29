import net from 'node:net';
import { describe, expect, it } from 'vitest';
import type { LogSink } from '../src/adapters/out/log/bridge-log.js';
import { start } from './helpers.js';

function collect() {
  const lines: string[] = [];
  const sink: LogSink = { colour: false, speech: false, write: (line) => lines.push(line) };
  return { lines, sinks: [sink] };
}

describe('a failed start', () => {
  it('is written to the bridge log with its stack, whatever failed', async () => {
    const { lines, sinks } = collect();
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
    const { lines, sinks } = collect();
    const blocker = net.createServer();
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve));
    const { port } = blocker.address() as net.AddressInfo;
    try {
      await expect(start({ http: { port } }, { sinks })).rejects.toThrow('already in use');
    } finally {
      await new Promise((resolve) => blocker.close(resolve));
    }

    const errors = lines.filter((line) => line.includes(' ERROR '));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(`Cannot listen on 127.0.0.1:${port}`);
  });
});
