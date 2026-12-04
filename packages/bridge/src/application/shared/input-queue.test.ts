import { getEventListeners } from 'node:events';
import { describe, expect, it } from 'vitest';
import { MemoryLogger } from '../../../test/fakes.js';
import { shuttingDown } from './abort.js';
import { SerialInputQueue } from './input-queue.js';

function setup() {
  const shutdown = new AbortController();
  const logger = new MemoryLogger();
  const queue = new SerialInputQueue({ shutdown: shutdown.signal, logger });
  return { queue, shutdown, logger };
}

/** A task that ends when `end` is called. */
function pending() {
  let end!: () => void;
  const done = new Promise<void>((resolve) => (end = resolve));
  return { task: () => done, end };
}

describe('SerialInputQueue', () => {
  it('runs one task at a time, also after one that failed', async () => {
    const { queue } = setup();
    const calls: string[] = [];
    const first = pending();
    const a = queue.exclusive(async () => {
      calls.push('a');
      await first.task();
      throw new Error('a failed');
    });
    const b = queue.exclusive(() => Promise.resolve(calls.push('b')));
    await new Promise((resolve) => setImmediate(resolve));
    expect(calls).toEqual(['a']);
    first.end();
    await expect(a).rejects.toThrow('a failed');
    await b;
    expect(calls).toEqual(['a', 'b']);
  });

  it('never runs a task whose signal aborted while queued, and logs what stays unsent', async () => {
    const { queue, logger } = setup();
    const first = pending();
    void queue.exclusive(first.task);
    const client = new AbortController();
    let ran = false;
    const queued = queue.exclusive(
      () => Promise.resolve((ran = true)),
      client.signal,
      () => 'click not sent',
    );
    client.abort(new Error('the client hung up'));
    first.end();
    await expect(queued).rejects.toThrow('the client hung up');
    expect(ran).toBe(false);
    expect(logger.lines).toEqual(['warn click not sent (the client hung up)']);
  });

  it('refuses tasks once the bridge shuts down, and keeps no listener', async () => {
    const { queue, shutdown } = setup();
    await queue.exclusive(() => Promise.resolve());
    expect(getEventListeners(shutdown.signal, 'abort')).toHaveLength(0);
    shutdown.abort(shuttingDown());
    await expect(queue.exclusive(() => Promise.resolve())).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
    });
  });
});
