import {
  API_PREFIX,
  checkDto,
  ConfigSchema,
  SessionListSchema,
  SpeechEntrySchema,
  SpeechListSchema,
  StartSessionResponseSchema,
  StatusSchema,
  type ConfigDto,
  type ConfigPatchDto,
  type DtoOf,
  type DtoSchema,
  type MarkerRequestDto,
  type SessionListDto,
  type SpeechEntryDto,
  type StartSessionRequestDto,
  type StartSessionResponseDto,
  type StatusDto,
} from '@screenreader-speech-capture/shared';
import type { BridgeProcess } from '../support/bridge-process.js';
import { expect } from './fixtures.js';

// The bridge's HTTP API, for what a UI test sets up and checks next to the browser.

/** An answer of the API with `status`. */
async function call(
  bridge: BridgeProcess,
  method: string,
  path: string,
  status: number,
  body?: unknown,
): Promise<Response> {
  const response = await fetch(`${bridge.url}${API_PREFIX}${path}`, {
    method,
    ...(body === undefined
      ? {}
      : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  });
  expect(response.status, `${method} ${path}`).toBe(status);
  return response;
}

/** The JSON body of an answer, if it matches the contract. */
async function read<S extends DtoSchema>(schema: S, response: Response): Promise<DtoOf<S>> {
  const check = checkDto(schema, await response.json());
  if (!check.ok) throw new Error(`${check.field}: ${check.message}`);
  return check.value;
}

/** The entries in the buffer, at most the API's default page. */
export async function getEntries(bridge: BridgeProcess): Promise<SpeechEntryDto[]> {
  return (await read(SpeechListSchema, await call(bridge, 'GET', '/speech', 200))).entries;
}

export async function addMarker(bridge: BridgeProcess, label: string): Promise<SpeechEntryDto> {
  const body: MarkerRequestDto = { label };
  return read(SpeechEntrySchema, await call(bridge, 'POST', '/markers', 201, body));
}

export async function startSession(
  bridge: BridgeProcess,
  name: string,
): Promise<StartSessionResponseDto> {
  const body: StartSessionRequestDto = { name };
  return read(StartSessionResponseSchema, await call(bridge, 'POST', '/sessions', 201, body));
}

export async function endSession(bridge: BridgeProcess): Promise<void> {
  await call(bridge, 'POST', '/sessions/end', 204);
}

export async function listSessions(bridge: BridgeProcess): Promise<SessionListDto> {
  return read(SessionListSchema, await call(bridge, 'GET', '/sessions', 200));
}

/** `DELETE /speech`: everything. */
export async function clearSpeech(bridge: BridgeProcess): Promise<void> {
  await call(bridge, 'DELETE', '/speech', 204);
}

export async function getStatus(bridge: BridgeProcess): Promise<StatusDto> {
  return read(StatusSchema, await call(bridge, 'GET', '/status', 200));
}

/** `GET /config`: the settings in use. */
export async function getConfig(bridge: BridgeProcess): Promise<ConfigDto> {
  return read(ConfigSchema, await call(bridge, 'GET', '/config', 200));
}

/** `PUT /config`: saves settings for the next start. */
export async function updateConfig(bridge: BridgeProcess, patch: ConfigPatchDto): Promise<void> {
  await call(bridge, 'PUT', '/config', 200, patch);
}

/** Capture is asynchronous: waits until the bridge has recorded `text`. */
export async function waitForSpeech(bridge: BridgeProcess, text: string): Promise<void> {
  await expect
    .poll(async () => (await getEntries(bridge)).map((entry) => entry.text))
    .toContain(text);
}
