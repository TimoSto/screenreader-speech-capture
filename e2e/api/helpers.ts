import {
  API_PREFIX,
  checkDto,
  LatestMarkerSchema,
  SessionSchema,
  SpeechEntrySchema,
  SpeechListSchema,
  StartSessionResponseSchema,
  WaitResultSchema,
  type DtoOf,
  type DtoSchema,
  type LatestMarkerDto,
  type MarkerRequestDto,
  type SpeechEntryDto,
  type SpeechListDto,
  type StartSessionRequestDto,
  type StartSessionResponseDto,
  type WaitResultDto,
} from '@screenreader-speech-capture/shared';
import { expect, onTestFinished, vi } from 'vitest';
import { startBridge, type BridgeOptions, type BridgeProcess } from '../support/bridge-process.js';
import { openSse } from '../support/sse.js';

/** A bridge that is stopped after the test. */
export async function startTestBridge(options?: BridgeOptions): Promise<BridgeProcess> {
  const bridge = await startBridge(options);
  onTestFinished(() => bridge.stop());
  return bridge;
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

const post = (bridge: BridgeProcess, path: string, body: unknown) =>
  fetch(`${bridge.url}${API_PREFIX}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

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
  session?: number | 'current' | 'active' | 'none',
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
): Promise<StartSessionResponseDto> {
  const body: StartSessionRequestDto = { name };
  return read(await post(bridge, '/sessions', body), 201, StartSessionResponseSchema);
}

/** `POST /sessions/end`: ends the current session. */
export async function endSession(bridge: BridgeProcess): Promise<void> {
  const url = `${bridge.url}${API_PREFIX}/sessions/end`;
  expect((await fetch(url, { method: 'POST' })).status).toBe(204);
}

/** `DELETE /speech`: everything, or the speech of one `session` scope. */
export async function clearSpeech(
  bridge: BridgeProcess,
  session?: number | 'current' | 'active' | 'none',
): Promise<void> {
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
  options: { lastEventId?: number } = {},
) {
  const { lastEventId } = options;
  const stream = await openSse(
    `${bridge.url}${API_PREFIX}/speech/stream`,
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
