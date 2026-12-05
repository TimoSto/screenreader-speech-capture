import type http from 'node:http';
import type { Logger } from '../../../application/ports/out/logger.js';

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

/**
 * Runs `task` and passes its result to `reply`. A client that hangs up first aborts the task's
 * signal; what the task then rejects with is dropped. Both the start of the wait and a hang-up are
 * logged at debug, as a request of the kind `name`.
 */
export async function whileConnected<T>(
  {
    req,
    res,
    logger,
  }: { req: http.IncomingMessage; res: http.ServerResponse; logger: Pick<Logger, 'debug'> },
  name: string,
  task: (signal: AbortSignal) => Promise<T>,
  reply: (result: T) => void,
): Promise<void> {
  const signal = hangUpSignal(req, res);
  const noticed = () => logger.debug(`${name}: the client hung up before the answer`);
  if (signal.aborted) noticed();
  else signal.addEventListener('abort', noticed, { once: true });
  let result: T;
  try {
    const pending = task(signal);
    // After the call: by then, a wait follows the log and input is in the queue.
    logger.debug(`${name}: waiting`);
    result = await pending;
  } catch (error) {
    // Nobody left to answer, and a client hanging up is not an error.
    if (signal.aborted) return;
    throw error;
  }
  reply(result);
}
