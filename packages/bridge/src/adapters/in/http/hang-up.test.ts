import { EventEmitter } from 'node:events';
import type http from 'node:http';
import { describe, expect, it } from 'vitest';
import { hangUpSignal } from './hang-up.js';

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
