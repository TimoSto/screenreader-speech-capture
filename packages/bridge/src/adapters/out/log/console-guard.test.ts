import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { guardStream } from './console-guard.js';

describe('guardStream', () => {
  it('takes every error and reports the first one once', () => {
    const stream = new EventEmitter();
    const guard = guardStream(stream);
    const reported: string[] = [];
    guard.onClosed((error) => reported.push(error.message));
    expect(guard.closed).toBe(false);

    stream.emit('error', new Error('write EPIPE'));
    stream.emit('error', new Error('again'));

    expect(guard.closed).toBe(true);
    expect(reported).toEqual(['write EPIPE']);
  });

  it('reports a failure from before anyone listened', () => {
    const stream = new EventEmitter();
    const guard = guardStream(stream);
    stream.emit('error', new Error('write EPIPE'));

    const reported: string[] = [];
    guard.onClosed((error) => reported.push(error.message));

    expect(reported).toEqual(['write EPIPE']);
  });

  it('listens to a stream only once', () => {
    const stream = new EventEmitter();
    expect(guardStream(stream)).toBe(guardStream(stream));
    expect(stream.listenerCount('error')).toBe(1);
  });
});
