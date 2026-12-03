import {
  SessionSchema,
  SpeechEntrySchema,
  type DtoSchema,
} from '@screenreader-speech-capture/shared';
import type { StreamEvent } from '../../../application/ports/out/bridge-api.js';
import {
  BridgeHttpError,
  BridgeUnreachableError,
  INVALID_RESPONSE,
} from '../../../domain/errors.js';
import { REQUEST_TIMEOUT_MS, type BridgeTransport } from './bridge-transport.js';
import { parseBody } from './check-body.js';
import { httpError } from './http-error.js';
import { toEntry, toSession } from './mappers.js';
import { parseSse, type SseMessage } from './sse-parser.js';

/**
 * The live feed counts as dead after this long without a byte: the bridge sends a `: ping`
 * every 15 s, so this is three missed pings (a half-open connection never reports an error).
 */
const STREAM_IDLE_MS = 45_000;

/** One connection to the live feed, as the port's `streamSpeech` promises it. */
export async function* streamSpeech(
  transport: BridgeTransport,
  options: {
    lastEventId: number | null;
    session?: number | undefined;
    signal: AbortSignal;
  },
): AsyncGenerator<StreamEvent> {
  const { lastEventId, session, signal } = options;
  // Aborted by the caller, or by the watchdog when the bridge stays silent.
  const controller = new AbortController();
  const close = () => controller.abort(signal.reason);
  signal.addEventListener('abort', close, { once: true });
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  const watch = (ms: number, reason: string) => {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => controller.abort(new Error(reason)), ms);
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
    if (!response.body) return;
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
    if (error instanceof BridgeUnreachableError || error instanceof BridgeHttpError) throw error;
    const cause: unknown = controller.signal.aborted ? controller.signal.reason : error;
    throw new BridgeUnreachableError(await transport.base(), { cause });
  } finally {
    clearTimeout(watchdog);
    signal.removeEventListener('abort', close);
    // Closes the connection when the consumer stops early.
    controller.abort();
  }
}

/** The feed event for one SSE message, `undefined` for events this client doesn't know. */
function toStreamEvent({ event, data, id }: SseMessage): StreamEvent | undefined {
  switch (event) {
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
      return { type: event };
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
