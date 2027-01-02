import {
  SessionSchema,
  SpeechEntrySchema,
  type DtoSchema,
  type StreamEventName,
} from '@screenreader-speech-capture/shared';
import { BridgeUnreachableError, INVALID_RESPONSE } from '../../../domain/errors.js';
import type { SpeechFeedEvent } from '../../../application/ports/out/bridge-api.js';
import type { Clock } from '../../../application/ports/out/clock.js';
import { discard, REQUEST_TIMEOUT_MS, type BridgeTransport } from './bridge-transport.js';
import { parseBody } from './check-body.js';
import { httpError } from './http-error.js';
import { toEntry, toSession } from './mappers.js';
import { parseSse, type SseMessage } from './sse-parser.js';
import { causeText } from './cause-text.js';
import { isClassified } from './feed-errors.js';

/**
 * The live feed counts as dead after this long without a byte: the bridge sends a `: ping`
 * every 15 s, so this is three missed pings (a half-open connection never reports an error).
 */
export const STREAM_IDLE_MS = 45_000;

/**
 * What one connection to the live feed delivers: the feed events, plus `position` first on a
 * connection without `lastEventId`: the `seq` of the newest entry the bridge had
 * recorded, from where a reconnect picks up if no entry came before the connection dropped.
 */
export type StreamEvent = SpeechFeedEvent | { type: 'position'; seq: number };

export interface ConnectionOptions {
  lastEventId: number | null;
  session?: number | undefined;
  signal: AbortSignal;
}

/** One connection: ends or throws when it drops; `signal` closes it. */
export type Connect = (options: ConnectionOptions) => AsyncIterable<StreamEvent>;

/**
 * One connection to the live feed (`GET /api/v1/speech/stream`). With `lastEventId` the bridge
 * first replays the buffered entries with `seq > lastEventId`, after a `truncated` if some are
 * missing (all of them if `lastEventId` is above every `seq` the bridge handed out). With
 * `session`, only that session's entries. `resilient-feed.ts` makes the port's feed of
 * these. The watchdogs run on `clock`, so tests can let the bridge stay silent without waiting.
 */
export async function* streamSpeech(
  transport: BridgeTransport,
  clock: Clock,
  options: ConnectionOptions,
): AsyncGenerator<StreamEvent> {
  const { lastEventId, session, signal } = options;
  // An 'abort' listener never fires for a signal that has already aborted: closed before it opened.
  if (signal.aborted) return;
  // Aborted by the caller, or by the watchdog when the bridge stays silent.
  const controller = new AbortController();
  const close = () => controller.abort(signal.reason);
  signal.addEventListener('abort', close, { once: true });
  // One sleep at a time; setting the watchdog again ends the previous one.
  let watchdog: AbortController | undefined;
  const watch = (ms: number, reason: string) => {
    watchdog?.abort();
    const timer = new AbortController();
    watchdog = timer;
    clock.sleep(ms, timer.signal).then(
      () => controller.abort(new Error(reason)),
      () => {
        // set again, or the stream ended
      },
    );
  };
  try {
    watch(REQUEST_TIMEOUT_MS, `no answer within ${REQUEST_TIMEOUT_MS} ms`);
    const query = session === undefined ? '' : `?session=${session}`;
    const response = await transport.request('GET', `/speech/stream${query}`, {
      headers: {
        accept: 'text/event-stream',
        ...(lastEventId === null ? {} : { 'last-event-id': String(lastEventId) }),
      },
      signal: controller.signal,
    });
    const answer = 'The bridge answered GET /speech/stream';
    if (!response.body) {
      throw httpError(response.status, INVALID_RESPONSE, `${answer} without a body`);
    }
    const type = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
    if (type !== 'text/event-stream') {
      // For a cloned response, cancellation can wait for the other reader. Fail the feed now.
      void discard(response);
      const detail = type
        ? `with ${type} instead of text/event-stream`
        : 'without a Content-Type header';
      throw httpError(response.status, INVALID_RESPONSE, `${answer} ${detail}`);
    }
    const text = response.body.pipeThrough(new TextDecoderStream());
    async function* watched(): AsyncGenerator<string> {
      watch(STREAM_IDLE_MS, `no data for ${STREAM_IDLE_MS} ms`);
      for await (const chunk of text) {
        watch(STREAM_IDLE_MS, `no data for ${STREAM_IDLE_MS} ms`);
        yield chunk;
      }
    }
    for await (const message of parseSse(watched())) {
      const event = toStreamEvent(message);
      if (event) yield event;
    }
  } catch (error) {
    if (signal.aborted) return;
    if (isClassified(error)) throw error;
    const cause: unknown = controller.signal.aborted ? controller.signal.reason : error;
    throw new BridgeUnreachableError(await transport.base(), {
      cause,
      causeText: causeText(cause),
    });
  } finally {
    watchdog?.abort();
    signal.removeEventListener('abort', close);
    // Closes the connection when the consumer stops early.
    controller.abort();
  }
}

/** The feed event for one SSE message, `undefined` for events this client doesn't know. */
function toStreamEvent({ event, data, id }: SseMessage): StreamEvent | undefined {
  // Unknown names fall through: a newer bridge may send more.
  const name = event as StreamEventName;
  switch (name) {
    case 'entry':
      return { type: 'entry', entry: toEntry(parseEvent(SpeechEntrySchema, data, event)) };
    case 'session':
      return { type: 'session', session: toSession(parseEvent(SessionSchema, data, event)) };
    case 'position': {
      // The `seq` is the event's `id`, so a plain `EventSource` follows it too.
      const seq = id !== undefined && /^\d+$/.test(id) ? Number(id) : NaN;
      if (!Number.isSafeInteger(seq)) {
        throw httpError(
          200,
          INVALID_RESPONSE,
          `the live feed's position event has no valid id (${JSON.stringify(id)})`,
        );
      }
      return { type: 'position', seq };
    }
    case 'clear':
    case 'truncated':
      return { type: name };
    default:
      // New event types may come in minor API versions.
      return undefined;
  }
}

/** The data of an SSE event, checked against the contract like a response body. */
function parseEvent<S extends DtoSchema>(schema: S, data: string, event: string) {
  let body: unknown;
  try {
    body = JSON.parse(data);
  } catch {
    body = data;
  }
  return parseBody(schema, body, 200, `the live feed's ${event} event`);
}
