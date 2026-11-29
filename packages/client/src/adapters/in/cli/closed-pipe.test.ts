import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { closedPipe } from './closed-pipe.js';

const failure = (code: string) => Object.assign(new Error(`write ${code}`), { code });

describe('closedPipe', () => {
  it('aborts on EPIPE, also when it comes again', () => {
    const stream = new EventEmitter();
    const closed = closedPipe(stream);
    expect(closed.aborted).toBe(false);
    stream.emit('error', failure('EPIPE'));
    stream.emit('error', failure('EPIPE'));
    expect(closed.aborted).toBe(true);
  });

  it('throws any other write error', () => {
    const stream = new EventEmitter();
    const closed = closedPipe(stream);
    expect(() => stream.emit('error', failure('ENOSPC'))).toThrow('write ENOSPC');
    expect(closed.aborted).toBe(false);
  });
});
