import { once } from 'node:events';
import http from 'node:http';
import type net from 'node:net';
import {
  API_PREFIX,
  API_VERSION,
  checkDto,
  ConfigOverridesSchema,
  ConfigSchema,
  ERROR_STATUS,
  ErrorBodySchema,
  InputCaptureSchema,
  KeysRequestSchema,
  type KeysRequestDto,
  MarkerRequestSchema,
  SessionListSchema,
  SpeechEntrySchema,
  SpeechListSchema,
  StatusSchema,
  type ConfigDto,
  type DtoSchema,
  type ErrorBodyDto,
  type ErrorCode,
  type MarkerRequestDto,
  type ServiceStatusDto,
  type SessionListDto,
  type SpeechEntryDto,
  type StatusDto,
} from '@screenreader-speech-capture/shared';

// A bridge that answers what a test scripts, for the states a real one can't produce on demand.
// Whatever a test gives it is checked against the contract, so it can't drift from the bridge.

/** `value`, if it matches the contract. Throws in the test that gave it. */
function checked<T>(schema: DtoSchema, value: T): T {
  const check = checkDto(schema, value);
  if (!check.ok)
    throw new Error(`The stub's answer is not valid at ${check.field}: ${check.message}`);
  return value;
}

const OFF: ServiceStatusDto = {
  state: 'stopped',
  version: '1.65.1',
  port: 3000,
  restarts: 0,
  exitCode: null,
  lastError: null,
};

/** The status of a bridge that is ready, with both services off and nothing recorded. */
function idleStatus(): StatusDto {
  return {
    bridge: {
      version: '1.2.3',
      apiVersion: API_VERSION,
      state: 'ready',
      startedAt: '2026-01-01T00:00:00.000Z',
    },
    tcp: {
      listening: true,
      host: '127.0.0.1',
      port: 4449,
      encoding: 'windows-1252',
      connections: [],
      lastSpeechAt: null,
    },
    buffer: { size: 0, maxEntries: 10_000, firstSeq: null, lastSeq: null },
    playwright: { ...OFF },
    mcp: { ...OFF, version: '0.0.86', port: 8931 },
    session: { current: null, count: 0 },
    input: {
      native: { available: true, backend: 'robotjs', reason: null },
      focus: { available: true, backend: 'koffi', reason: null },
    },
  };
}

/** A configuration with the defaults. */
function defaultConfig(): ConfigDto {
  return {
    tcp: { host: '127.0.0.1', port: 4449, encoding: 'windows-1252', maxLineBytes: 65_536 },
    http: { host: '0.0.0.0', port: 5151, allowedHosts: [] },
    playwright: { enabled: false, port: 3000, version: null },
    mcp: { enabled: false, port: 8931 },
    buffer: { maxEntries: 10_000 },
    log: { level: 'info', file: null, consoleSpeech: false },
  };
}

/** A route of the API, without its prefix. */
export type StubRoute =
  | 'GET /status'
  | 'GET /sessions'
  | 'GET /speech'
  | 'GET /speech/stream'
  | 'GET /config'
  | 'GET /config/overrides'
  | 'POST /markers'
  | 'POST /input/keys'
  // Without an answer of their own: only for `refuse`.
  | 'POST /sessions'
  | 'POST /sessions/end'
  | 'DELETE /sessions'
  | 'DELETE /speech'
  | 'PUT /config';

export interface StubRequest {
  /** `GET /status`: the method and the path without the API's prefix. */
  readonly route: string;
  readonly query: URLSearchParams;
  /** The `Last-Event-ID` of a stream's reconnect. */
  readonly lastEventId: string | undefined;
  /** The body, parsed from its JSON; `undefined` without one. */
  readonly body: unknown;
}

export interface StubBridge {
  /** Origin of the stubbed HTTP API. */
  readonly url: string;
  /** What `GET /status` answers. Starts as an idle, healthy bridge. */
  status: StatusDto;
  /** What `GET /sessions` answers. Starts without any. */
  sessions: SessionListDto;
  /** The requests received, oldest first. */
  readonly requests: readonly StubRequest[];
  /** Records a line of speech outside any session and sends it to the open streams. */
  say(text: string): void;
  /** Ends the open speech streams. Later ones wait for an answer until `resumeStreams`. */
  dropStreams(): void;
  resumeStreams(): void;
  /** Runs `run` whenever `route` is requested, before the stub answers. */
  on(route: StubRoute, run: () => void): void;
  /** Answers `route` with an error from now on. */
  refuse(
    route: StubRoute,
    code: ErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ): void;
  /** Drops every connection and request from now on, as if the bridge were gone. */
  down(): void;
  /** Answers again. */
  up(): void;
  stop(): Promise<void>;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function sendError(res: http.ServerResponse, error: ErrorBodyDto['error']): void {
  sendJson(res, ERROR_STATUS[error.code], checked(ErrorBodySchema, { error }));
}

/** Starts a stubbed bridge on a free loopback port. */
export async function startStubBridge(): Promise<StubBridge> {
  let status = checked(StatusSchema, idleStatus());
  let sessions = checked<SessionListDto>(SessionListSchema, {
    sessions: [],
    currentId: null,
    outsideEntries: 0,
  });
  // Both what runs and what is saved: nothing waits for a restart.
  const config = checked(ConfigSchema, defaultConfig());
  let gone = false;
  const requests: StubRequest[] = [];
  const refusals = new Map<string, ErrorBodyDto['error']>();
  const hooks = new Map<string, () => void>();
  const entries: SpeechEntryDto[] = [];
  /** The open speech streams, and the scope each one asked for. */
  const streams = new Map<http.ServerResponse, string | null>();
  /** Streams to start once they are resumed; `undefined` while they are answered at once. */
  let waiting: (() => void)[] | undefined;

  /** Whether `entry` belongs to the `session=` scope of a request. */
  const inScope = (entry: SpeechEntryDto, session: string | null) =>
    session === null || String(entry.sessionId ?? 'none') === session;
  const frame = (entry: SpeechEntryDto) =>
    `id: ${entry.seq}\nevent: entry\ndata: ${JSON.stringify(entry)}\n\n`;
  /** The buffered entries of a scope after `since`. */
  const after = (since: number, session: string | null) =>
    entries.filter((entry) => entry.seq > since && inScope(entry, session));

  const startStream = (res: http.ServerResponse, since: number, session: string | null) => {
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
    res.flushHeaders();
    for (const entry of after(since, session)) res.write(frame(entry));
    streams.set(res, session);
    res.once('close', () => streams.delete(res));
  };

  /** Records an entry outside any session and sends it to the open streams. */
  const record = (
    from: Pick<SpeechEntryDto, 'kind' | 'text' | 'source' | 'connectionId'>,
  ): SpeechEntryDto => {
    const entry = checked<SpeechEntryDto>(SpeechEntrySchema, {
      ...from,
      seq: entries.length + 1,
      receivedAt: new Date().toISOString(),
      voice: null,
      sessionId: null,
    });
    entries.push(entry);
    for (const [res, session] of streams) if (inScope(entry, session)) res.write(frame(entry));
    return entry;
  };

  const answer = (req: http.IncomingMessage, res: http.ServerResponse, body: unknown) => {
    const { pathname, searchParams } = new URL(req.url ?? '/', 'http://stub');
    const route = `${req.method} ${pathname.slice(API_PREFIX.length)}`;
    const lastEventId = req.headers['last-event-id']?.toString();
    requests.push({ route, query: searchParams, lastEventId, body });
    const startSeq = entries.length;
    hooks.get(route)?.();
    const refusal = refusals.get(route);
    if (refusal) return sendError(res, refusal);
    const session = searchParams.get('session');
    switch (route) {
      case 'GET /status':
        return sendJson(res, 200, status);
      case 'GET /sessions':
        return sendJson(res, 200, sessions);
      case 'GET /config':
        return sendJson(res, 200, config);
      case 'GET /config/overrides':
        return sendJson(res, 200, checked(ConfigOverridesSchema, { overrides: {} }));
      case 'GET /speech': {
        const page = after(Number(searchParams.get('since') ?? 0), session);
        const answer = { entries: page, truncated: false, hasMore: false };
        return sendJson(res, 200, checked(SpeechListSchema, answer));
      }
      case 'GET /speech/stream': {
        const since = Number(lastEventId ?? searchParams.get('since') ?? 0);
        const start = () => startStream(res, since, session);
        return waiting ? void waiting.push(start) : start();
      }
      case 'POST /markers': {
        const { label } = checked(MarkerRequestSchema, body as MarkerRequestDto);
        const marker = { kind: 'marker', text: label, source: 'api', connectionId: null } as const;
        return sendJson(res, 201, record(marker));
      }
      case 'POST /input/keys': {
        const { capture } = checked(KeysRequestSchema, body as KeysRequestDto);
        if (capture === undefined) {
          res.writeHead(204);
          return res.end();
        }
        // What the route's hook said while the keys were "sent", answered at once.
        const spoken = after(startSeq, null);
        const answer = {
          status: spoken.length > 0 ? 'silent' : 'no-speech',
          startSeq,
          entries: spoken,
          omitted: 0,
          truncated: false,
        };
        return sendJson(res, 200, checked(InputCaptureSchema, answer));
      }
      default:
        return sendError(res, {
          code: 'NOT_FOUND',
          message: `The stub has no answer for ${route}`,
        });
    }
  };

  const server = http.createServer((req, res) => {
    if (gone) return req.socket.destroy();
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      answer(req, res, text === '' ? undefined : (JSON.parse(text) as unknown));
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as net.AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    get status() {
      return status;
    },
    set status(next) {
      status = checked(StatusSchema, next);
    },
    get sessions() {
      return sessions;
    },
    set sessions(next) {
      sessions = checked(SessionListSchema, next);
    },
    requests,
    say: (text) => {
      record({ kind: 'speech', text, source: 'tcp', connectionId: 1 });
    },
    on: (route, run) => {
      hooks.set(route, run);
    },
    dropStreams: () => {
      waiting = [];
      for (const res of streams.keys()) res.end();
    },
    resumeStreams: () => {
      const starts = waiting ?? [];
      waiting = undefined;
      for (const start of starts) start();
    },
    refuse: (route, code, message, details) => {
      refusals.set(route, { code, message, ...(details === undefined ? {} : { details }) });
    },
    down: () => {
      gone = true;
      server.closeAllConnections();
    },
    up: () => {
      gone = false;
    },
    stop: async () => {
      server.close();
      server.closeAllConnections();
      await once(server, 'close');
    },
  };
}
