import type http from 'node:http';

/**
 * Aborts when the connection closes before `res` is sent, and at once if it already has. It
 * watches the socket: the response of a connection that closed earlier, or of a pipelined request
 * waiting its turn, never emits `close`.
 */
export function hangUpSignal(req: http.IncomingMessage, res: http.ServerResponse): AbortSignal {
  const controller = new AbortController();
  const { socket } = req;
  const hungUp = () => controller.abort(new Error('the client hung up'));
  if (socket.destroyed) hungUp();
  else {
    socket.once('close', hungUp);
    // A kept connection serves further requests: don't collect a listener for each.
    res.once('finish', () => socket.off('close', hungUp));
  }
  return controller.signal;
}
