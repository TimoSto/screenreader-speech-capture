import { EventEmitter } from 'node:events';
import type http from 'node:http';
import { describe, expect, it } from 'vitest';
import { MemoryLogger } from '../../../../test/fakes.js';
import { hangUpSignal, whileConnected } from './hang-up.js';

function exchange(destroyed = false) {
  const socket = Object.assign(new EventEmitter(), { destroyed });
  const req = { socket } as unknown as http.IncomingMessage;
  const res = new EventEmitter() as unknown as http.ServerResponse;
  return { socket, req, res };
}

describe('hangUpSignal', () => {
  it('aborts when the connection closes before the answer', () => {
    const { socket, req, res } = exchange();
    const signal = hangUpSignal(req, res);
    expect(signal.aborted).toBe(false);
    socket.emit('close');
    expect(signal.reason).toMatchObject({ message: 'the client hung up' });
  });

  it('is aborted at once for a connection that closed before', () => {
    const { req, res } = exchange(true);
    expect(hangUpSignal(req, res).aborted).toBe(true);
  });

  it('stops listening once the answer is sent, so a kept connection collects nothing', () => {
    const { socket, req, res } = exchange();
    const signal = hangUpSignal(req, res);
    res.emit('finish');
    expect(socket.listenerCount('close')).toBe(0);
    socket.emit('close');
    expect(signal.aborted).toBe(false);
  });
});

describe('whileConnected', () => {
  it('answers with what the task resolves with', async () => {
    const { req, res } = exchange();
    const logger = new MemoryLogger();
    const replies: string[] = [];
    await whileConnected(
      { req, res, logger },
      'job',
      () => Promise.resolve('done'),
      (result) => replies.push(result),
    );
    expect(replies).toEqual(['done']);
    expect(logger.lines).toEqual(['debug job: waiting']);
  });

  it('logs a client that hangs up and drops the failure that causes', async () => {
    const { socket, req, res } = exchange();
    const logger = new MemoryLogger();
    const replies: unknown[] = [];
    const pending = whileConnected(
      { req, res, logger },
      'job',
      (signal) =>
        new Promise((_, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        }),
      (result) => replies.push(result),
    );
    socket.emit('close');
    await pending;
    expect(replies).toEqual([]);
    expect(logger.lines).toEqual([
      'debug job: waiting',
      'debug job: the client hung up before the answer',
    ]);
  });

  it('logs a client that was gone from the start', async () => {
    const { req, res } = exchange(true);
    const logger = new MemoryLogger();
    await whileConnected(
      { req, res, logger },
      'job',
      (signal) => Promise.reject(signal.reason as Error),
      () => {},
    );
    expect(logger.lines).toEqual([
      'debug job: the client hung up before the answer',
      'debug job: waiting',
    ]);
  });

  it('rejects with a failure of a client that is still there', async () => {
    const { req, res } = exchange();
    await expect(
      whileConnected(
        { req, res, logger: new MemoryLogger() },
        'job',
        () => Promise.reject(new Error('broken')),
        () => {},
      ),
    ).rejects.toThrow('broken');
  });
});
