import {
  AnyErrorBodySchema,
  API_PREFIX,
  API_VERSION,
  API_VERSION_HEADER,
  FocusedWindowSchema,
  LatestMarkerSchema,
  API_LIMITS,
  checkDto,
  CLIENT_HEADER,
  InputCaptureSchema,
  SessionListSchema,
  SessionSchema,
  SpeechEntrySchema,
  SpeechListSchema,
  StartSessionResponseSchema,
  StatusSchema,
  type DtoOf,
  type DtoSchema,
  type KeysRequestDto,
  type MarkerRequestDto,
  type InputAvailabilityDto,
  type ServiceStatusDto,
  type CaptureOptionsDto,
  type ClickRequestDto,
  type FocusRequestDto,
  type InputCaptureDto,
  type SessionDto,
  type SpeechEntryDto,
  type StartSessionRequestDto,
  type StatusDto,
} from '@screenreader-speech-capture/shared';
import type {
  BridgeApi,
  CaptureRequest,
  InputCapture,
  SpeechPage,
  StreamEvent,
} from '../../../application/ports/out/bridge-api.js';
import { checkApiVersion } from '../../../domain/api-version.js';
import {
  BridgeHttpError,
  BridgeUnreachableError,
  INVALID_RESPONSE,
} from '../../../domain/errors.js';
import type {
  BridgeStatus,
  InputAvailability,
  ServiceStatus,
} from '../../../domain/bridge-status.js';
import type { Session, SessionList, SessionRef, StartedSession } from '../../../domain/session.js';
import type {
  FocusedWindow,
  FocusTarget,
  MouseButton,
  ScreenPoint,
} from '../../../domain/native-input.js';
import type { SpeechEntry } from '../../../domain/speech-entry.js';
import { parseSse, type SseMessage } from './sse-parser.js';

/** A request that gets no answer in this time fails as unreachable (the bridge answers at once). */
const REQUEST_TIMEOUT_MS = 10_000;

/**
 * The live feed counts as dead after this long without a byte: the bridge sends a `: ping`
 * every 15 s, so this is three missed pings (a half-open connection never reports an error).
 */
const STREAM_IDLE_MS = 45_000;

interface RequestOptions {
  body?: unknown;
  headers?: Record<string, string>;
  /** Replaces the default timeout. */
  signal?: AbortSignal;
}

interface FetchBridgeApiOptions {
  /** Resolves the bridge URL (no trailing slash). Called once, on the first request. */
  baseUrl: () => Promise<string>;
  /** Sent as `X-SR-Speech-Client` with every request, so the bridge can tell clients apart. */
  clientName?: string | undefined;
  fetch?: typeof fetch;
}

/** {@link BridgeApi} over `fetch` (docs/usage/http-api.md). */
export class FetchBridgeApi implements BridgeApi {
  #baseUrl: Promise<string> | undefined;

  constructor(private readonly options: FetchBridgeApiOptions) {}

  async status(): Promise<BridgeStatus> {
    return toStatus(await this.json(StatusSchema, 'GET', '/status'));
  }

  async listSpeech(query: {
    since: number;
    limit?: number;
    session?: SessionRef;
  }): Promise<SpeechPage> {
    const params = new URLSearchParams({ since: String(query.since) });
    if (query.limit !== undefined) params.set('limit', String(query.limit));
    if (query.session !== undefined) params.set('session', String(query.session));
    const page = await this.json(SpeechListSchema, 'GET', `/speech?${params.toString()}`);
    return {
      entries: page.entries.map(toEntry),
      truncated: page.truncated,
      hasMore: page.hasMore,
    };
  }

  async clear(session?: SessionRef | 'none'): Promise<void> {
    const query = session === undefined ? '' : `?session=${encodeURIComponent(String(session))}`;
    await this.request('DELETE', `/speech${query}`);
  }

  async mark(label: string): Promise<SpeechEntry> {
    const body: MarkerRequestDto = { label };
    return toEntry(await this.json(SpeechEntrySchema, 'POST', '/markers', { body }));
  }

  async latestMarker(label: string, session?: SessionRef): Promise<SpeechEntry | null> {
    const query = new URLSearchParams({ label });
    if (session !== undefined) query.set('session', String(session));
    const { marker } = await this.json(
      LatestMarkerSchema,
      'GET',
      `/markers/latest?${query.toString()}`,
    );
    return marker && toEntry(marker);
  }

  async startSession(request: { name: string; run?: string | undefined }): Promise<StartedSession> {
    const body: StartSessionRequestDto = {
      name: request.name,
      ...(request.run === undefined ? {} : { run: request.run }),
    };
    const started = await this.json(StartSessionResponseSchema, 'POST', '/sessions', { body });
    return { ...toSession(started), replaced: started.replaced && toSession(started.replaced) };
  }

  async endSession(): Promise<void> {
    await this.request('POST', '/sessions/end');
  }

  async deleteSession(id: number): Promise<void> {
    await this.request('DELETE', `/sessions?session=${String(id)}`);
  }

  async click(request: ScreenPoint & { button?: MouseButton | undefined }): Promise<void> {
    await this.request('POST', '/input/click', { body: clickBody(request) });
  }

  async pressKeys(request: {
    keys: string | readonly string[];
    delayMs?: number | undefined;
  }): Promise<void> {
    await this.request('POST', '/input/keys', { body: keysBody(request) });
  }

  async focusWindow(request: {
    target: FocusTarget;
    title?: string | undefined;
  }): Promise<FocusedWindow> {
    const body: FocusRequestDto = {
      target: request.target,
      ...(request.title === undefined ? {} : { title: request.title }),
    };
    // Up to 2 s on the bridge while the browser sets its window title, plus the request itself.
    return this.json(FocusedWindowSchema, 'POST', '/input/focus', {
      body,
      signal: AbortSignal.timeout(2000 + REQUEST_TIMEOUT_MS),
    });
  }

  async captureClick(
    request: ScreenPoint & { button?: MouseButton | undefined; capture: CaptureRequest },
  ): Promise<InputCapture> {
    const body: ClickRequestDto = { ...clickBody(request), capture: captureBody(request.capture) };
    return toInputCapture(
      await this.json(InputCaptureSchema, 'POST', '/input/click', {
        body,
        signal: captureTimeout(request.capture),
      }),
    );
  }

  async captureKeys(request: {
    keys: string | readonly string[];
    delayMs?: number | undefined;
    capture: CaptureRequest;
  }): Promise<InputCapture> {
    const body: KeysRequestDto = { ...keysBody(request), capture: captureBody(request.capture) };
    return toInputCapture(
      await this.json(InputCaptureSchema, 'POST', '/input/keys', {
        body,
        signal: captureTimeout(request.capture),
      }),
    );
  }

  async listSessions(): Promise<SessionList> {
    const list = await this.json(SessionListSchema, 'GET', '/sessions');
    return { sessions: list.sessions.map(toSession), currentId: list.currentId };
  }

  async *streamSpeech(options: {
    lastEventId: number | null;
    session?: number | undefined;
    signal: AbortSignal;
  }): AsyncGenerator<StreamEvent> {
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
      const response = await this.request('GET', `/speech/stream${query}`, {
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
      throw new BridgeUnreachableError(await this.base(), { cause });
    } finally {
      clearTimeout(watchdog);
      signal.removeEventListener('abort', close);
      // Closes the connection when the consumer stops early.
      controller.abort();
    }
  }

  /**
   * The answer's JSON body, checked against `schema` (`INVALID_RESPONSE` if it isn't JSON or
   * doesn't match). A connection lost while the body arrives is `BridgeUnreachableError`.
   */
  private async json<S extends DtoSchema>(
    schema: S,
    method: string,
    path: string,
    options?: RequestOptions,
  ): Promise<DtoOf<S>> {
    const response = await this.request(method, path, options);
    let text: string;
    try {
      text = await response.text();
    } catch (error) {
      throw new BridgeUnreachableError(await this.base(), { cause: error });
    }
    const what = `${method} ${path.split('?')[0]}`;
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new BridgeHttpError(
        response.status,
        INVALID_RESPONSE,
        `The bridge answered ${what} with a body that is not JSON`,
      );
    }
    return parseBody(schema, body, response.status, what);
  }

  private async request(
    method: string,
    path: string,
    options: RequestOptions = {},
  ): Promise<Response> {
    const base = await this.base();
    const { body } = options;
    const { clientName } = this.options;
    const headers = {
      ...options.headers,
      ...(clientName === undefined ? {} : { [CLIENT_HEADER]: clientName }),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    };
    let response: Response;
    try {
      response = await (this.options.fetch ?? fetch)(`${base}${API_PREFIX}${path}`, {
        method,
        signal: options.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch (error) {
      throw new BridgeUnreachableError(base, { cause: error });
    }
    // Every answer carries the bridge's API version (since 1.22): checked before the body, which
    // another major version may shape differently (docs/usage/http-api.md#versioning). Without
    // the header, the bridge is older than 1.22 and so speaks major 1.
    const version = response.headers.get(API_VERSION_HEADER);
    if (version !== null) checkApiVersion(version, API_VERSION);
    if (!response.ok) throw await toHttpError(response);
    return response;
  }

  private base(): Promise<string> {
    this.#baseUrl ??= this.options.baseUrl().catch((error: unknown) => {
      this.#baseUrl = undefined;
      throw error;
    });
    return this.#baseUrl;
  }
}

/**
 * `body` checked against the contract. A body that doesn't match fails here, at the boundary,
 * with what was wrong, instead of somewhere inside the client.
 */
function parseBody<S extends DtoSchema>(
  schema: S,
  body: unknown,
  status: number,
  what: string,
): DtoOf<S> {
  const checked = checkDto(schema, body);
  if (checked.ok) return checked.value;
  throw new BridgeHttpError(
    status,
    INVALID_RESPONSE,
    `The bridge answered ${what} with an unexpected body: ${checked.field}: ${checked.message}`,
  );
}

function clickBody(request: ScreenPoint & { button?: MouseButton | undefined }): ClickRequestDto {
  return {
    x: request.x,
    y: request.y,
    ...(request.button === undefined ? {} : { button: request.button }),
  };
}

function keysBody(request: {
  keys: string | readonly string[];
  delayMs?: number | undefined;
}): KeysRequestDto {
  return {
    keys: typeof request.keys === 'string' ? request.keys : [...request.keys],
    ...(request.delayMs === undefined ? {} : { delayMs: request.delayMs }),
  };
}

function captureBody(capture: CaptureRequest): CaptureOptionsDto {
  const body: CaptureOptionsDto = {};
  for (const key of ['quietForMs', 'firstWithinMs', 'timeoutMs', 'settleMs'] as const) {
    const value = capture[key];
    if (value !== undefined) body[key] = value;
  }
  return body;
}

/**
 * A capture answers after the speech paused: up to `settleMs` (at most `timeoutMs`) before the
 * input and `timeoutMs` after it, plus the usual time for the request itself.
 */
function captureTimeout(capture: CaptureRequest): AbortSignal {
  const timeout = capture.timeoutMs ?? API_LIMITS.capture.timeoutMs.default;
  const settle = Math.min(capture.settleMs ?? 0, timeout);
  return AbortSignal.timeout(settle + timeout + REQUEST_TIMEOUT_MS);
}

function toInputCapture(dto: InputCaptureDto): InputCapture {
  return { ...dto, entries: dto.entries.map(toEntry) };
}

async function toHttpError(response: Response): Promise<BridgeHttpError> {
  const body: unknown = await response.json().catch(() => undefined);
  const parsed = checkDto(AnyErrorBodySchema, body);
  if (!parsed.ok) {
    // Not the bridge's error format, for example a proxy in between.
    return new BridgeHttpError(response.status, 'HTTP_ERROR', response.statusText);
  }
  const { error } = parsed.value;
  return new BridgeHttpError(response.status, error.code, error.message, error.details);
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
        throw new BridgeHttpError(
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

const toEntry = (dto: SpeechEntryDto): SpeechEntry => ({
  seq: dto.seq,
  kind: dto.kind,
  text: dto.text,
  receivedAt: dto.receivedAt,
  source: dto.source,
  voice: dto.voice,
  connectionId: dto.connectionId,
  sessionId: dto.sessionId ?? null,
});

// Field by field, so a field the domain model gains without a DTO source is a compile error.
const toSession = (dto: SessionDto): Session => ({
  id: dto.id,
  name: dto.name,
  run: dto.run,
  client: dto.client,
  startedAt: dto.startedAt,
  endedAt: dto.endedAt,
  startSeq: dto.startSeq,
  firstSeq: dto.firstSeq,
  lastSeq: dto.lastSeq,
  entries: dto.entries,
});

const toServiceStatus = (dto: ServiceStatusDto): ServiceStatus => ({
  state: dto.state,
  version: dto.version,
  port: dto.port,
  restarts: dto.restarts,
  exitCode: dto.exitCode,
});

const toInputAvailability = (dto: InputAvailabilityDto): InputAvailability => ({
  available: dto.available,
  backend: dto.backend,
  reason: dto.reason,
});

const toStatus = ({
  bridge,
  tcp,
  buffer,
  playwright,
  mcp,
  session,
  input,
}: StatusDto): BridgeStatus => ({
  bridge: {
    version: bridge.version,
    apiVersion: bridge.apiVersion,
    state: bridge.state,
    startedAt: bridge.startedAt,
  },
  tcp: {
    listening: tcp.listening,
    host: tcp.host,
    port: tcp.port,
    encoding: tcp.encoding,
    connections: tcp.connections.map(({ id, voice, connectedAt }) => ({ id, voice, connectedAt })),
  },
  buffer: {
    size: buffer.size,
    maxEntries: buffer.maxEntries,
    firstSeq: buffer.firstSeq,
    lastSeq: buffer.lastSeq,
  },
  playwright: toServiceStatus(playwright),
  mcp: toServiceStatus(mcp),
  session: {
    current: session.current === null ? null : toSession(session.current),
    count: session.count,
  },
  input: {
    native: toInputAvailability(input.native),
    focus: toInputAvailability(input.focus),
  },
});
