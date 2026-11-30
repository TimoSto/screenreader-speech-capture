import {
  AnyErrorBodySchema,
  API_PREFIX,
  checkDto,
  CLIENT_HEADER,
  ConfigOverridesSchema,
  ConfigSchema,
  EndSessionResponseSchema,
  LatestMarkerSchema,
  SessionListSchema,
  SessionSchema,
  SpeechEntrySchema,
  SpeechListSchema,
  StartSessionResponseSchema,
  StatusSchema,
  WaitResultSchema,
  type ConfigDto,
  type ConfigOverridesDto,
  type ConfigPatchDto,
  type DtoOf,
  type DtoSchema,
  type EndSessionResponseDto,
  type LatestMarkerDto,
  type MarkerRequestDto,
  type SessionListDto,
  type SpeechEntryDto,
  type SpeechListDto,
  type StartSessionRequestDto,
  type StartSessionResponseDto,
  type StatusDto,
  type WaitResultDto,
} from '@screenreader-speech-capture/shared';
import { expect, onTestFinished, vi } from 'vitest';
import { startBridge, type BridgeOptions, type BridgeProcess } from '../support/bridge-process.js';
import { openSse } from '../support/sse.js';

/** Stops `bridge` after the test. */
function stopAfterTest(bridge: BridgeProcess): BridgeProcess {
  onTestFinished(() => bridge.stop());
  return bridge;
}

/** A bridge that is stopped after the test. */
export async function startTestBridge(options?: BridgeOptions): Promise<BridgeProcess> {
  return stopAfterTest(await startBridge(options));
}

/** Restarts `bridge` with the same files; the new one is stopped after the test. */
export async function restartTestBridge(bridge: BridgeProcess): Promise<BridgeProcess> {
  return stopAfterTest(await bridge.restart());
}

/** `value`, if it matches the contract. */
function checked<S extends DtoSchema>(schema: S, value: unknown): DtoOf<S> {
  const check = checkDto(schema, value);
  if (!check.ok) throw new Error(`${check.field}: ${check.message}`);
  return check.value;
}

/** The JSON body of an answer with `status` that matches the contract. */
async function read<S extends DtoSchema>(
  response: Response,
  status: number,
  schema: S,
): Promise<DtoOf<S>> {
  expect(response.status).toBe(status);
  return checked(schema, await response.json());
}

/** A `session=` value of a request. */
export type SessionScope = number | 'current' | 'active' | 'none';

/** The header that names a client, or none. */
const clientHeaders = (client: string | undefined): Record<string, string> =>
  client === undefined ? {} : { [CLIENT_HEADER]: client };

const post = (bridge: BridgeProcess, path: string, body: unknown, client?: string) =>
  fetch(`${bridge.url}${API_PREFIX}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...clientHeaders(client) },
    body: JSON.stringify(body),
  });

/** An answer with `status` and the API's error body with `code`. Returns the error. */
export async function expectError(response: Response, status: number, code: string) {
  const { error } = await read(response, status, AnyErrorBodySchema);
  expect(error.code).toBe(code);
  return error;
}

/** `GET /status`. */
export async function getStatus(bridge: BridgeProcess): Promise<StatusDto> {
  return read(await fetch(`${bridge.url}${API_PREFIX}/status`), 200, StatusSchema);
}

/** `GET /config`: the settings in use, or the ones the next start will use (`saved`). */
export async function getConfig(bridge: BridgeProcess, view?: 'saved'): Promise<ConfigDto> {
  const query = view === undefined ? '' : `?view=${view}`;
  return read(await fetch(`${bridge.url}${API_PREFIX}/config${query}`), 200, ConfigSchema);
}

/** `GET /config/overrides`: what sets each setting the config file can't change. */
export async function getOverrides(
  bridge: BridgeProcess,
): Promise<ConfigOverridesDto['overrides']> {
  const response = await fetch(`${bridge.url}${API_PREFIX}/config/overrides`);
  return (await read(response, 200, ConfigOverridesSchema)).overrides;
}

/** `PUT /config` with any patch, also an invalid one. */
export function putConfig(bridge: BridgeProcess, patch: unknown): Promise<Response> {
  return fetch(`${bridge.url}${API_PREFIX}/config`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(patch),
  });
}

/** `PUT /config` with a valid patch: what the next start will use. */
export async function updateConfig(
  bridge: BridgeProcess,
  patch: ConfigPatchDto,
): Promise<ConfigDto> {
  return read(await putConfig(bridge, patch), 200, ConfigSchema);
}

/** `GET /speech`. `query` is without the `?`. */
export async function getSpeech(bridge: BridgeProcess, query = ''): Promise<SpeechListDto> {
  const response = await fetch(`${bridge.url}${API_PREFIX}/speech?${query}`);
  return read(response, 200, SpeechListSchema);
}

/** `GET /speech/wait`, which answers `200` on a match and on a timeout. */
export async function waitRequest(
  bridge: BridgeProcess,
  query: Record<string, string>,
): Promise<WaitResultDto> {
  const search = new URLSearchParams(query).toString();
  const response = await fetch(`${bridge.url}${API_PREFIX}/speech/wait?${search}`);
  return read(response, 200, WaitResultSchema);
}

/** `POST /markers`: the new entry. */
export async function addMarker(bridge: BridgeProcess, label: string): Promise<SpeechEntryDto> {
  const body: MarkerRequestDto = { label };
  return read(await post(bridge, '/markers', body), 201, SpeechEntrySchema);
}

/** `GET /markers/latest`, in all entries or in a `session` scope. */
export async function latestMarker(
  bridge: BridgeProcess,
  label: string,
  session?: SessionScope,
): Promise<LatestMarkerDto['marker']> {
  const query = new URLSearchParams({ label });
  if (session !== undefined) query.set('session', String(session));
  const response = await fetch(`${bridge.url}${API_PREFIX}/markers/latest?${query.toString()}`);
  return (await read(response, 200, LatestMarkerSchema)).marker;
}

/** `POST /sessions`: the session that is current from now on. */
export async function startSession(
  bridge: BridgeProcess,
  name: string,
  { client }: { client?: string } = {},
): Promise<StartSessionResponseDto> {
  const body: StartSessionRequestDto = { name };
  return read(await post(bridge, '/sessions', body, client), 201, StartSessionResponseSchema);
}

/** `POST /sessions/end`: ends the current session. */
export async function endSession(bridge: BridgeProcess): Promise<void> {
  const url = `${bridge.url}${API_PREFIX}/sessions/end`;
  expect((await fetch(url, { method: 'POST' })).status).toBe(204);
}

/** `POST /sessions/end?session=<id>`: ends that session only if it is the current one. */
export async function endSessionById(
  bridge: BridgeProcess,
  id: number,
): Promise<EndSessionResponseDto['ended']> {
  const url = `${bridge.url}${API_PREFIX}/sessions/end?session=${id}`;
  return (await read(await fetch(url, { method: 'POST' }), 200, EndSessionResponseSchema)).ended;
}

/** `GET /sessions`. */
export async function listSessions(bridge: BridgeProcess): Promise<SessionListDto> {
  return read(await fetch(`${bridge.url}${API_PREFIX}/sessions`), 200, SessionListSchema);
}

/** `DELETE /sessions?session=<id>`: the answer, which is `204` for an ended session. */
export function deleteSession(bridge: BridgeProcess, id: number): Promise<Response> {
  return fetch(`${bridge.url}${API_PREFIX}/sessions?session=${id}`, { method: 'DELETE' });
}

/** `DELETE /speech`: everything, or the speech of one `session` scope. */
export async function clearSpeech(bridge: BridgeProcess, session?: SessionScope): Promise<void> {
  const query = session === undefined ? '' : `?session=${session}`;
  const url = `${bridge.url}${API_PREFIX}/speech${query}`;
  expect((await fetch(url, { method: 'DELETE' })).status).toBe(204);
}

/**
 * `GET /speech/stream`, closed after the test. `next` gives the next event with its data parsed;
 * the data of `entry` and `session` events matches the contract.
 */
export async function openSpeechStream(
  bridge: BridgeProcess,
  options: { lastEventId?: number; session?: SessionScope } = {},
) {
  const { lastEventId, session } = options;
  const query = session === undefined ? '' : `?session=${session}`;
  const stream = await openSse(
    `${bridge.url}${API_PREFIX}/speech/stream${query}`,
    lastEventId === undefined ? {} : { lastEventId: String(lastEventId) },
  );
  onTestFinished(() => stream.close());
  expect(stream.response.status).toBe(200);
  expect(stream.response.headers.get('content-type')).toContain('text/event-stream');
  const next = async () => {
    const { event, id, data } = await stream.next();
    const json: unknown = JSON.parse(data);
    const schemas: Partial<Record<string, DtoSchema>> = {
      entry: SpeechEntrySchema,
      session: SessionSchema,
    };
    const schema = schemas[event];
    return {
      event,
      id: id === undefined ? undefined : Number(id),
      data: schema ? checked(schema, json) : json,
    };
  };
  return {
    next,
    /** The next `count` events. */
    take: async (count: number) => {
      const events = [];
      while (events.length < count) events.push(await next());
      return events;
    },
    close: () => stream.close(),
  };
}

/**
 * Capture is asynchronous: reads until `text` is there and returns that page. Wait for the last
 * line a connection sent, then the lines before it are recorded too.
 */
export function waitForSpeech(bridge: BridgeProcess, text: string): Promise<SpeechListDto> {
  return vi.waitFor(
    async () => {
      const page = await getSpeech(bridge);
      expect(page.entries.map((entry) => entry.text)).toContain(text);
      return page;
    },
    { timeout: 5_000 },
  );
}
