// The requests of the bridge's HTTP API that the e2e tests make, with their answers checked
// against the contract. No test framework: Vitest (e2e/api) and Playwright (e2e/ui) both use them.
import {
  API_PREFIX,
  checkDto,
  CLIENT_HEADER,
  ConfigOverridesSchema,
  ConfigSchema,
  EndSessionResponseSchema,
  InputCaptureSchema,
  InputResultSchema,
  LatestMarkerSchema,
  SessionListSchema,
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
  type FocusRequestDto,
  type ClickRequestDto,
  type InputCaptureDto,
  type InputResultDto,
  type KeysRequestDto,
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
import type { BridgeProcess } from './bridge-process.js';

/** A `session=` value of a request. */
export type SessionScope = number | 'current' | 'active' | 'none';

/** What a request sends besides its method and path. */
interface Sent {
  /** Sent as JSON, also if it is not what the endpoint takes. */
  body?: unknown;
  /** The name of the client, for the header that names it. */
  client?: string | undefined;
}

function send(
  bridge: BridgeProcess,
  method: string,
  path: string,
  { body, client }: Sent = {},
): Promise<Response> {
  return fetch(`${bridge.url}${API_PREFIX}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(client === undefined ? {} : { [CLIENT_HEADER]: client }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

/** Returns `value` if it matches the contract, otherwise throws. */
export function checked<S extends DtoSchema>(schema: S, value: unknown): DtoOf<S> {
  const check = checkDto(schema, value);
  if (!check.ok) throw new Error(`${check.field}: ${check.message}`);
  return check.value;
}

/** `response`, if it has `status`; otherwise throws, naming the `request` and the body. */
async function withStatus(response: Response, status: number, request: string): Promise<Response> {
  if (response.status === status) return response;
  throw new Error(`${request}: ${response.status} instead of ${status}: ${await response.text()}`);
}

/** The JSON body of an answer with `status` that matches the contract. */
export async function read<S extends DtoSchema>(
  response: Response,
  status: number,
  schema: S,
  // `response.url` is empty for a `Response` a test built itself.
  request = response.url,
): Promise<DtoOf<S>> {
  return checked(schema, await (await withStatus(response, status, request)).json());
}

/** Sends a request and reads its answer with `status`. */
async function call<S extends DtoSchema>(
  bridge: BridgeProcess,
  method: string,
  path: string,
  status: number,
  schema: S,
  sent?: Sent,
): Promise<DtoOf<S>> {
  return read(await send(bridge, method, path, sent), status, schema, `${method} ${path}`);
}

/** Sends a request that answers `204`. */
async function run(bridge: BridgeProcess, method: string, path: string): Promise<void> {
  await withStatus(await send(bridge, method, path), 204, `${method} ${path}`);
}

export function getStatus(bridge: BridgeProcess): Promise<StatusDto> {
  return call(bridge, 'GET', '/status', 200, StatusSchema);
}

/** `GET /config`: the settings in use, or the ones the next start will use (`saved`). */
export function getConfig(bridge: BridgeProcess, view?: 'saved'): Promise<ConfigDto> {
  const query = view === undefined ? '' : `?view=${view}`;
  return call(bridge, 'GET', `/config${query}`, 200, ConfigSchema);
}

/** `GET /config/overrides`: what sets each setting the config file can't change. */
export async function getOverrides(
  bridge: BridgeProcess,
): Promise<ConfigOverridesDto['overrides']> {
  return (await call(bridge, 'GET', '/config/overrides', 200, ConfigOverridesSchema)).overrides;
}

/** `PUT /config` with any patch, also an invalid one. */
export function putConfig(bridge: BridgeProcess, patch: unknown): Promise<Response> {
  return send(bridge, 'PUT', '/config', { body: patch });
}

/** `PUT /config` with a valid patch: what the next start will use. */
export function updateConfig(bridge: BridgeProcess, patch: ConfigPatchDto): Promise<ConfigDto> {
  return call(bridge, 'PUT', '/config', 200, ConfigSchema, { body: patch });
}

/** `GET /speech`. `query` is without the `?`. */
export function getSpeech(bridge: BridgeProcess, query = ''): Promise<SpeechListDto> {
  return call(bridge, 'GET', `/speech?${query}`, 200, SpeechListSchema);
}

/** `GET /speech/wait`, which answers `200` on a match and on a timeout. */
export function waitRequest(
  bridge: BridgeProcess,
  query: Record<string, string>,
): Promise<WaitResultDto> {
  const search = new URLSearchParams(query).toString();
  return call(bridge, 'GET', `/speech/wait?${search}`, 200, WaitResultSchema);
}

/** `POST /markers`: the new entry. */
export function addMarker(
  bridge: BridgeProcess,
  label: string,
  level?: MarkerRequestDto['level'],
): Promise<SpeechEntryDto> {
  const body: MarkerRequestDto = level === undefined ? { label } : { label, level };
  return call(bridge, 'POST', '/markers', 201, SpeechEntrySchema, { body });
}

/** `GET /markers/latest`, in all entries or in a `session` scope. */
export async function latestMarker(
  bridge: BridgeProcess,
  label: string,
  session?: SessionScope,
): Promise<LatestMarkerDto['marker']> {
  const query = new URLSearchParams({ label });
  if (session !== undefined) query.set('session', String(session));
  const path = `/markers/latest?${query.toString()}`;
  return (await call(bridge, 'GET', path, 200, LatestMarkerSchema)).marker;
}

/** `POST /sessions`: the session that is current from now on. */
export function startSession(
  bridge: BridgeProcess,
  name: string,
  { client, run }: { client?: string; run?: string } = {},
): Promise<StartSessionResponseDto> {
  const body: StartSessionRequestDto = run === undefined ? { name } : { name, run };
  return call(bridge, 'POST', '/sessions', 201, StartSessionResponseSchema, { body, client });
}

/** `POST /sessions/end`: ends the current session. */
export function endSession(bridge: BridgeProcess): Promise<void> {
  return run(bridge, 'POST', '/sessions/end');
}

/** `POST /sessions/end?session=<id>`: ends that session only if it is the current one. */
export async function endSessionById(
  bridge: BridgeProcess,
  id: number,
): Promise<EndSessionResponseDto['ended']> {
  const path = `/sessions/end?session=${id}`;
  return (await call(bridge, 'POST', path, 200, EndSessionResponseSchema)).ended;
}

export function listSessions(bridge: BridgeProcess): Promise<SessionListDto> {
  return call(bridge, 'GET', '/sessions', 200, SessionListSchema);
}

/** `DELETE /sessions?session=<id>`: the answer, which is `204` for an ended session. */
export function deleteSession(bridge: BridgeProcess, id: number): Promise<Response> {
  return send(bridge, 'DELETE', `/sessions?session=${id}`);
}

/** `DELETE /speech`: everything, or the speech of one `session` scope. */
export function clearSpeech(bridge: BridgeProcess, session?: SessionScope): Promise<void> {
  const query = session === undefined ? '' : `?session=${session}`;
  return run(bridge, 'DELETE', `/speech${query}`);
}

/** `POST /input/keys` without `capture`. */
export function pressKeys(bridge: BridgeProcess, body: KeysRequestDto): Promise<InputResultDto> {
  return call(bridge, 'POST', '/input/keys', 200, InputResultSchema, { body });
}

/** `POST /input/keys` with `capture`: answers with the speech the keys caused. */
export function captureKeys(
  bridge: BridgeProcess,
  body: KeysRequestDto & Required<Pick<KeysRequestDto, 'capture'>>,
): Promise<InputCaptureDto> {
  return call(bridge, 'POST', '/input/keys', 200, InputCaptureSchema, { body });
}

/** `POST /input/click` without `capture`. */
export function click(bridge: BridgeProcess, body: ClickRequestDto): Promise<InputResultDto> {
  return call(bridge, 'POST', '/input/click', 200, InputResultSchema, { body });
}

/** `POST /input/focus`, with any answer. */
export function focusRequest(bridge: BridgeProcess, body: FocusRequestDto): Promise<Response> {
  return send(bridge, 'POST', '/input/focus', { body });
}
