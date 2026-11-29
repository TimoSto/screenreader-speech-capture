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
  InputResultSchema,
  NUMPAD_KEYS,
  parseKeyChord,
  EndSessionResponseSchema,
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
  KeyPress,
  SpeechPage,
  StreamEvent,
} from '../../../application/ports/out/bridge-api.js';
import { checkApiVersion, isOlderApi } from '../../../domain/api-version.js';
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
  InputResult,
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

/**
 * How long input may wait in the bridge's queue behind other input, on top of the time it takes
 * itself. A client that gives up cancels what isn't sent (docs/usage/client.md#input-requests).
 */
const INPUT_QUEUE_MS = 15_000;

interface RequestOptions {
  body?: unknown;
  headers?: Record<string, string>;
  /** How long the request may take. Default {@link REQUEST_TIMEOUT_MS}. */
  timeoutMs?: number;
  /** Replaces the timeout. */
  signal?: AbortSignal;
  /** Sends keys or a click: a failure without an answer may have sent them. */
  input?: boolean;
  /** What the request needs from the bridge, to explain a failure of an older one. */
  needs?: Needs;
}

/**
 * The API versions a request needs, by the way an older bridge fails it
 * (docs/usage/http-api.md#versioning).
 */
interface Needs {
  /** The endpoint exists since: older answers `404 NOT_FOUND`. */
  endpoint?: string;
  /** A parameter or field is known since: older answers `400` naming it. */
  fields?: Readonly<Record<string, string>>;
  /** The answer has this shape since: an older one doesn't match the contract. */
  answer?: string;
}

/** `session=active`, the one value of the parameter that came late. */
const activeSession = (session: unknown): Readonly<Record<string, string>> =>
  session === 'active' ? { session: '1.23' } : {};

const INPUT_NEEDS: Needs = { endpoint: '1.14' };
/** The first API version with `expectedTarget`. */
const GUARD_API = '1.32';
const CAPTURE_NEEDS: Needs = { endpoint: '1.14', fields: { capture: '1.19' }, answer: '1.19' };

/** `needs` of a key request: an older bridge refuses the `keys` that name a numpad key. */
function keyNeeds(needs: Needs, keys: string | readonly string[]): Needs {
  const numpad = (typeof keys === 'string' ? [keys] : keys).some((chord) => {
    const parsed = parseKeyChord(chord);
    return parsed.ok && (NUMPAD_KEYS as readonly string[]).includes(parsed.chord.key);
  });
  return numpad ? { ...needs, fields: { ...needs.fields, keys: '1.30' } } : needs;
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
    return toStatus(await this.json(StatusSchema, 'GET', '/status', { needs: { answer: '1.24' } }));
  }

  async listSpeech(query: {
    since: number;
    limit?: number;
    session?: SessionRef;
  }): Promise<SpeechPage> {
    const params = new URLSearchParams({ since: String(query.since) });
    if (query.limit !== undefined) params.set('limit', String(query.limit));
    if (query.session !== undefined) params.set('session', String(query.session));
    const page = await this.json(SpeechListSchema, 'GET', `/speech?${params.toString()}`, {
      needs: { fields: activeSession(query.session) },
    });
    return {
      entries: page.entries.map(toEntry),
      truncated: page.truncated,
      hasMore: page.hasMore,
    };
  }

  async clear(session?: SessionRef | 'none'): Promise<void> {
    const query = session === undefined ? '' : `?session=${encodeURIComponent(String(session))}`;
    await this.request('DELETE', `/speech${query}`, {
      needs: { fields: activeSession(session) },
    });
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
      { needs: { endpoint: '1.20', fields: activeSession(session) } },
    );
    return marker && toEntry(marker);
  }

  async startSession(request: { name: string; run?: string | undefined }): Promise<StartedSession> {
    const body: StartSessionRequestDto = {
      name: request.name,
      ...(request.run === undefined ? {} : { run: request.run }),
    };
    const started = await this.json(StartSessionResponseSchema, 'POST', '/sessions', {
      body,
      needs: { endpoint: '1.3', answer: '1.10' },
    });
    return { ...toSession(started), replaced: started.replaced && toSession(started.replaced) };
  }

  async endSession(session?: number): Promise<boolean> {
    if (session === undefined) {
      await this.request('POST', '/sessions/end');
      return true;
    }
    const path = `/sessions/end?session=${String(session)}`;
    const response = await this.request('POST', path);
    // A bridge that ignores the parameter answers as without it: the current session has ended.
    if (response.status === 204) return true;
    const { ended } = await this.body(EndSessionResponseSchema, response, 'POST', path);
    return ended !== null;
  }

  async deleteSession(id: number): Promise<void> {
    await this.request('DELETE', `/sessions?session=${String(id)}`, {
      needs: { endpoint: '1.16' },
    });
  }

  async click(request: ScreenPoint & { button?: MouseButton | undefined }): Promise<InputResult> {
    return this.input('/input/click', {
      body: clickBody(request),
      timeoutMs: inputTimeout(),
      input: true,
      needs: INPUT_NEEDS,
    });
  }

  async pressKeys(request: KeyPress): Promise<InputResult> {
    await this.requireGuard(request);
    return this.input('/input/keys', {
      body: keysBody(request),
      timeoutMs: inputTimeout(sequenceMs(request)),
      input: true,
      needs: keyNeeds(INPUT_NEEDS, request.keys),
    });
  }

  async focusWindow(request: {
    target: FocusTarget;
    title?: string | undefined;
  }): Promise<FocusedWindow> {
    const body: FocusRequestDto = {
      target: request.target,
      ...(request.title === undefined ? {} : { title: request.title }),
    };
    // Up to 2 s on the bridge while the browser sets its window title.
    return this.json(FocusedWindowSchema, 'POST', '/input/focus', {
      body,
      timeoutMs: inputTimeout(2000),
      needs: { endpoint: '1.21' },
    });
  }

  async captureClick(
    request: ScreenPoint & { button?: MouseButton | undefined; capture: CaptureRequest },
  ): Promise<InputCapture> {
    const body: ClickRequestDto = { ...clickBody(request), capture: captureBody(request.capture) };
    return toInputCapture(
      await this.json(InputCaptureSchema, 'POST', '/input/click', {
        body,
        timeoutMs: inputTimeout(captureMs(request.capture)),
        input: true,
        needs: CAPTURE_NEEDS,
      }),
    );
  }

  async captureKeys(request: KeyPress & { capture: CaptureRequest }): Promise<InputCapture> {
    await this.requireGuard(request);
    const body: KeysRequestDto = { ...keysBody(request), capture: captureBody(request.capture) };
    return toInputCapture(
      await this.json(InputCaptureSchema, 'POST', '/input/keys', {
        body,
        timeoutMs: inputTimeout(sequenceMs(request) + captureMs(request.capture)),
        input: true,
        needs: keyNeeds(CAPTURE_NEEDS, request.keys),
      }),
    );
  }

  async listSessions(): Promise<SessionList> {
    const list = await this.json(SessionListSchema, 'GET', '/sessions', {
      needs: { endpoint: '1.3', answer: '1.15' },
    });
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
   * Rejects before keys with an `expectedTarget` reach a bridge that doesn't know it: one before
   * API 1.25 ignores unknown fields and would send them to any window.
   */
  private async requireGuard({ expectedTarget }: KeyPress): Promise<void> {
    if (expectedTarget === undefined) return;
    const response = await this.request('GET', '/status');
    // Only the header is needed. Without it, the bridge is older than 1.22.
    const bridge = response.headers.get(API_VERSION_HEADER);
    await response.body?.cancel();
    if (bridge !== null && !isOlderApi(bridge, GUARD_API)) return;
    throw new BridgeHttpError(
      409,
      'WRONG_WINDOW',
      `The bridge speaks ${bridge === null ? 'an API before 1.22' : `API ${bridge}`}, and ` +
        `expectedTarget needs API ${GUARD_API} or later: update the bridge. No key was sent`,
    );
  }

  /** An input request without a capture. */
  private async input(path: string, options: RequestOptions): Promise<InputResult> {
    const response = await this.request('POST', path, options);
    // A bridge before API 1.31 answers without a body.
    if (response.status === 204) return {};
    return this.body(InputResultSchema, response, 'POST', path, options);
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
    try {
      return await this.body(schema, response, method, path, options);
    } catch (error) {
      if (!(error instanceof BridgeHttpError)) throw error;
      throw await this.explain(error, response, options);
    }
  }

  /** The body of `response`, checked as {@link FetchBridgeApi.json} says. */
  private async body<S extends DtoSchema>(
    schema: S,
    response: Response,
    method: string,
    path: string,
    options?: RequestOptions,
  ): Promise<DtoOf<S>> {
    let text: string;
    try {
      text = await response.text();
    } catch (error) {
      throw new BridgeUnreachableError(await this.base(), {
        cause: error,
        // The bridge answered, so it got the input.
        inputMayHaveBeenSent: options?.input === true,
      });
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
        signal: options.signal ?? AbortSignal.timeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS),
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch (error) {
      throw new BridgeUnreachableError(base, {
        cause: error,
        inputMayHaveBeenSent: options.input === true && !neverConnected(error),
      });
    }
    // Every answer carries the bridge's API version (since 1.22): checked before the body, which
    // another major version may shape differently (docs/usage/http-api.md#versioning). Without
    // the header, the bridge is older than 1.22 and so speaks major 1.
    const version = response.headers.get(API_VERSION_HEADER);
    if (version !== null) checkApiVersion(version, API_VERSION);
    if (!response.ok) throw await this.explain(await toHttpError(response), response, options);
    return response;
  }

  /**
   * `error`, saying to update the bridge if that is why the request failed: it failed the way an
   * older bridge fails it, and the bridge is older than what it needs.
   */
  private async explain(
    error: BridgeHttpError,
    response: Response,
    options?: RequestOptions,
  ): Promise<BridgeHttpError> {
    const needed = neededFor(error, options?.needs);
    if (needed === undefined) return error;
    const bridge = response.headers.get(API_VERSION_HEADER) ?? (await this.askVersion());
    if (bridge === undefined || !isOlderApi(bridge, needed)) return error;
    // A 2xx to input: the bridge did it, only its answer is no good.
    const sent =
      options?.input === true && response.ok
        ? '. The input was sent: check what happened before sending it again'
        : '';
    return new BridgeHttpError(
      error.status,
      error.code,
      error.reason,
      error.details,
      `The bridge speaks API ${bridge}, this client API ${API_VERSION}, and this call needs API ` +
        `${needed} or later: update the bridge${sent}`,
    );
  }

  /**
   * The API version of a bridge that sends no header (before 1.22), `undefined` if it can't be
   * read. Only the version is looked at: such a bridge's status doesn't match this contract.
   */
  private async askVersion(): Promise<string | undefined> {
    try {
      const response = await this.request('GET', '/status');
      const status = (await response.json()) as { bridge?: { apiVersion?: unknown } } | null;
      const version = status?.bridge?.apiVersion;
      return typeof version === 'string' ? version : undefined;
    } catch {
      return undefined;
    }
  }

  private base(): Promise<string> {
    this.#baseUrl ??= this.options.baseUrl().catch((error: unknown) => {
      this.#baseUrl = undefined;
      throw error;
    });
    return this.#baseUrl;
  }
}

/** The API version `error` shows to be missing, if the request says it can fail that way. */
function neededFor(error: BridgeHttpError, needs: Needs | undefined): string | undefined {
  if (error.code === INVALID_RESPONSE) return needs?.answer;
  if (error.status === 404 && error.code === 'NOT_FOUND') return needs?.endpoint;
  const field = error.details?.['field'];
  if (error.status !== 400 || typeof field !== 'string') return undefined;
  const fields = needs?.fields ?? {};
  return Object.hasOwn(fields, field) ? fields[field] : undefined;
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

function keysBody(request: KeyPress): KeysRequestDto {
  const { expectedTarget } = request;
  return {
    keys: typeof request.keys === 'string' ? request.keys : [...request.keys],
    ...(request.delayMs === undefined ? {} : { delayMs: request.delayMs }),
    ...(expectedTarget === undefined ? {} : { expectedTarget }),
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

/** The timeout of an input request that takes `ownMs` on the bridge. */
function inputTimeout(ownMs = 0): number {
  return REQUEST_TIMEOUT_MS + INPUT_QUEUE_MS + ownMs;
}

/**
 * A time from the caller as the bridge will use it. What the bridge refuses must not break the
 * timeout (`AbortSignal.timeout` takes no negative or fractional number): it answers the 400.
 */
function bounded(value: number | undefined, range: { default: number; max: number }): number {
  if (value === undefined || !Number.isFinite(value)) return range.default;
  return Math.min(Math.max(Math.ceil(value), 0), range.max);
}

/** The pauses of a key sequence. */
function sequenceMs(request: {
  keys: string | readonly string[];
  delayMs?: number | undefined;
}): number {
  const { delayMs, maxKeys } = API_LIMITS.input;
  const chords = typeof request.keys === 'string' ? 1 : request.keys.length;
  const pauses = Math.min(Math.max(chords, 1), maxKeys) - 1;
  return pauses * bounded(request.delayMs, delayMs);
}

/**
 * A capture answers after the speech paused: up to `timeoutMs` after the input, and with
 * `settleMs` as long again before it (new speech keeps the bridge settling until then).
 */
function captureMs(capture: CaptureRequest): number {
  const timeout = bounded(capture.timeoutMs, API_LIMITS.capture.timeoutMs);
  return ((capture.settleMs ?? 0) > 0 ? timeout : 0) + timeout;
}

/**
 * Whether `error` (a failed `fetch`) shows that no connection was made, so the bridge can't have
 * got the request. Anything unknown counts as connected.
 */
function neverConnected(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const cause: unknown = error.cause;
  // One error per address tried, when the host has several.
  const causes: unknown[] = cause instanceof AggregateError ? cause.errors : [cause];
  return causes.length > 0 && causes.every(isConnectFailure);
}

function isConnectFailure(cause: unknown): boolean {
  if (!(cause instanceof Error)) return false;
  const { code, syscall, message } = cause as Error & { code?: string; syscall?: string };
  // By `syscall`: codes like `EHOSTUNREACH` also hit a connection that was already open.
  return (
    syscall === 'connect' ||
    syscall === 'getaddrinfo' ||
    code === 'UND_ERR_CONNECT_TIMEOUT' ||
    // `fetch` refuses these before it connects.
    message === 'bad port' ||
    message === 'unknown scheme'
  );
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
  lastError: dto.lastError,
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
    lastSpeechAt: tcp.lastSpeechAt,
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
