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
      incoming.on('end', () => {
        const status = incoming.statusCode ?? 0;
        const received = new Headers();
        for (let i = 0; i < incoming.rawHeaders.length; i += 2) {
          received.append(incoming.rawHeaders[i]!, incoming.rawHeaders[i + 1]!);
        }
        resolve(
          new Response(NO_BODY.has(status) ? null : Buffer.concat(chunks), {
            status,
            statusText: incoming.statusMessage ?? '',
            headers: received,
          }),
        );
      });
    };
    const send = new URL(url).protocol === 'https:' ? httpsRequest : httpRequest;
    const request = send(url, { method, headers, signal, agent: false }, answer);
    request.on('error', fail);
    request.end(body);
  });
}
