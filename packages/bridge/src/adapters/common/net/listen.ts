import type net from 'node:net';
import { StartupError } from '../../../application/ports/out/listener.js';
import {
  PortUnavailableError,
  type PortUnavailableReason,
} from '../../../application/ports/out/listener.js';

/**
 * Thrown when a listener can't start for another reason than its port being unavailable (for
 * example `EADDRNOTAVAIL`: an address this machine doesn't have). A port that is in use or not
 * allowed is a `PortUnavailableError`.
 */
export class ListenError extends StartupError {
  override readonly name = 'ListenError';

  constructor(
    message: string,
    readonly code: string | undefined,
  ) {
    super(message);
  }
}

const UNAVAILABLE: Readonly<Record<string, { reason: PortUnavailableReason; text: string }>> = {
  EADDRINUSE: {
    reason: 'in-use',
    text: 'the port is already in use (is another bridge running?)',
  },
  EACCES: {
    reason: 'denied',
    text:
      'the system does not allow this port (on Windows it may be in an excluded port range: ' +
      '`netsh interface ipv4 show excludedportrange protocol=tcp`)',
  },
};

/** The error `listen` rejects with when `server` fails to listen on `host:port`. */
export function listenFailure(
  error: NodeJS.ErrnoException,
  host: string,
  port: number,
): PortUnavailableError | ListenError {
  const where = `Cannot listen on ${host}:${port}`;
  const unavailable = error.code === undefined ? undefined : UNAVAILABLE[error.code];
  if (unavailable !== undefined) {
    return new PortUnavailableError(`${where}: ${unavailable.text}`, port, unavailable.reason);
  }
  return new ListenError(`${where}: ${error.message}`, error.code);
}

/**
 * Starts `server` on `host:port` and resolves with the bound port (useful with port 0).
 * Rejects with a `PortUnavailableError` or a `ListenError` that says what went wrong, naming the
 * port.
 */
export async function listen(server: net.Server, host: string, port: number): Promise<number> {
  await new Promise<void>((resolve, reject) => {
    const onError = (error: NodeJS.ErrnoException) => reject(listenFailure(error, host, port));
    server.once('error', onError);
    server.listen(port, host, () => {
      server.off('error', onError);
      resolve();
    });
  });
  return (server.address() as net.AddressInfo).port;
}
