import { once } from 'node:events';
import http from 'node:http';
import type net from 'node:net';
import {
  API_PREFIX,
  API_VERSION,
  checkDto,
  ConfigOverridesSchema,
  ConfigSchema,
  ErrorBodySchema,
  SessionListSchema,
  StatusSchema,
  type ConfigDto,
  type DtoSchema,
  type ServiceStatusDto,
  type SessionListDto,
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

export interface StubBridge {
  /** Origin of the stubbed HTTP API. */
  readonly url: string;
  /** What `GET /status` answers. Starts as an idle, healthy bridge. */
  status: StatusDto;
  /** What `GET /sessions` answers. Starts without any. */
  sessions: SessionListDto;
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

  const server = http.createServer((req, res) => {
    if (gone) return req.socket.destroy();
    const { pathname } = new URL(req.url ?? '/', 'http://stub');
    const route = `${req.method} ${pathname.slice(API_PREFIX.length)}`;
    // The request's body is of no use yet.
    req.resume();
    switch (route) {
      case 'GET /status':
        return sendJson(res, 200, status);
      case 'GET /sessions':
        return sendJson(res, 200, sessions);
      case 'GET /config':
        return sendJson(res, 200, config);
      case 'GET /config/overrides':
        return sendJson(res, 200, checked(ConfigOverridesSchema, { overrides: {} }));
      case 'GET /speech/stream':
        // Open, with nothing to say.
        res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
        return res.flushHeaders();
      default:
        return sendJson(
          res,
          404,
          checked(ErrorBodySchema, {
            error: { code: 'NOT_FOUND', message: `The stub has no answer for ${route}` },
          }),
        );
    }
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
