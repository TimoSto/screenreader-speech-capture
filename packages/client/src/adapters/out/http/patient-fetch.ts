// A request that may wait longer for its answer than `fetch` does
// (docs/implementation/decisions.md#requests-longer-than-fetch-waits-use-nodehttp).
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';

/** How long `fetch` waits for an answer's headers, whatever its signal allows. */
export const FETCH_HEADERS_TIMEOUT_MS = 300_000;

export interface PatientInit {
  method: string;
  headers: Record<string, string>;
  body?: string;
  signal: AbortSignal;
}

/** Statuses a `Response` takes no body with. */
const NO_BODY = new Set([204, 205, 304]);

/** Throws for an answer a `Response` can't be, such as a status over 599. */
function toResponse(incoming: IncomingMessage, body: Buffer): Response {
  const status = incoming.statusCode ?? 0;
  const headers = new Headers();
  for (let i = 0; i < incoming.rawHeaders.length; i += 2) {
    headers.append(incoming.rawHeaders[i]!, incoming.rawHeaders[i + 1]!);
  }
  return new Response(NO_BODY.has(status) ? null : body, {
    status,
    statusText: incoming.statusMessage ?? '',
    headers,
  });
}

/**
 * What the transport needs of `fetch`, over `node:http`, which only the signal ends. It fails like
 * `fetch`: with the signal's reason, or a `TypeError` whose `cause` is the network error. The
 * whole body is read before it resolves, and each call has a connection of its own, so input is
 * never written to one the bridge has just closed.
 */
export function patientFetch(url: string, init: PatientInit): Promise<Response> {
  const { method, headers, body, signal } = init;
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const fail = (cause: unknown) =>
      reject(signal.aborted ? (signal.reason as Error) : new TypeError('fetch failed', { cause }));
    const answer = (incoming: IncomingMessage) => {
      const chunks: Buffer[] = [];
      incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
      incoming.on('error', fail);
      // A throw in a listener would end the process, so it fails the request instead.
      incoming.on('end', () => {
        try {
          resolve(toResponse(incoming, Buffer.concat(chunks)));
        } catch (error) {
          fail(error);
        }
      });
    };
    const send = new URL(url).protocol === 'https:' ? httpsRequest : httpRequest;
    const request = send(url, { method, headers, signal, agent: false }, answer);
    request.on('error', fail);
    // A `101` is no answer and no error here: without this the promise would stay pending.
    request.on('upgrade', (_incoming, socket) => {
      socket.destroy();
      fail(new Error('the server switched protocols'));
    });
    // The connection is idle while the bridge works: keeps a NAT or firewall from forgetting it.
    request.setSocketKeepAlive(true, 60_000);
    // Bytes: with a string, Node writes the headers in the body's encoding, not as `fetch` does.
    request.end(body === undefined ? undefined : Buffer.from(body));
  });
}
