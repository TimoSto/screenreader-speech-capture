import { error, type RequestEvent } from '@sveltejs/kit';
import {
  AnyErrorBodySchema,
  API_PREFIX,
  CLIENT_HEADER,
  checkDto,
  InputCaptureSchema,
  type CaptureOptionsDto,
  type InputCaptureDto,
  ConfigOverridesSchema,
  ConfigSchema,
  SessionListSchema,
  SpeechEntrySchema,
  SpeechListSchema,
  StartSessionResponseSchema,
  StatusSchema,
  type ConfigDto,
  type ConfigOverridesDto,
  type ConfigPatchDto,
  type DtoOf,
  type DtoSchema,
  type KeysRequestDto,
  type SessionListDto,
  type SpeechEntryDto,
  type SpeechListDto,
  type StartSessionRequestDto,
  type StartSessionResponseDto,
  type StatusDto,
} from '@screenreader-speech-capture/shared';
import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import type { SessionScope } from '#lib/core/sessions.js';
import { warnSparingly } from './log.js';

type Fetch = RequestEvent['fetch'];

/** Which page of speech to read, as the browser asked; the bridge checks it. */
export interface SpeechPageQuery {
  since: string | null;
  limit: string | null;
}

/** The bridge's HTTP API as the BFF uses it: the only place the UI server talks to the bridge. */
export interface BridgeApi {
  status(): Promise<StatusDto>;
  sessions(): Promise<SessionListDto>;
  startSession(request: StartSessionRequestDto): Promise<StartSessionResponseDto>;
  /** Ends the session `id`; does nothing if it is not the current one. */
  endSession(id: number): Promise<void>;
  /** Deletes an ended session and its speech (the bridge refuses the current one). */
  deleteSession(id: number): Promise<void>;
  /**
   * Clears the speech of the current session or of `none` (`session`: an id or `none`); it keeps
   * running. With `null`, wipes all speech and all ended sessions; the current session stays, empty.
   */
  clearSpeech(session: SessionScope | null): Promise<void>;
  /** The configuration in use (`active`) or the one the next start will use (`saved`). */
  config(view: 'active' | 'saved'): Promise<ConfigDto>;
  /** The settings a flag or environment variable sets: the config file can't change them. */
  configOverrides(): Promise<ConfigOverridesDto>;
  /**
   * Saves a partial config for the next start and answers with the saved config. Rejects with the
   * bridge's status and message, plus `field` (`tcp.port`) when the bridge names one.
   */
  updateConfig(patch: ConfigPatchDto): Promise<ConfigDto>;
  /** Presses keys in the foreground window of the bridge's machine and answers with the speech they caused; `signal` ends the capture. */
  captureKeys(
    keys: KeysRequestDto['keys'],
    capture: CaptureOptionsDto,
    signal: AbortSignal,
  ): Promise<InputCaptureDto>;
  /** Inserts a marker; the bridge files it under the current session (or outside any). */
  addMarker(label: string): Promise<SpeechEntryDto>;
  /** One page of a scope's entries with `seq > since`, oldest first (`session`: an id or `none`). */
  speech(session: SessionScope | null, page: SpeechPageQuery): Promise<SpeechListDto>;
  /**
   * Opens the bridge's SSE stream (`session`: an id or `none`). The body is passed on as it is,
   * so `Last-Event-ID` replays and every event name reach the browser untouched.
   */
  openSpeechStream(
    session: SessionScope | null,
    lastEventId: string | null,
    signal: AbortSignal,
  ): Promise<Response>;
}

/** Named in the bridge's logs when this UI ends or replaces another client's session. */
const UI_CLIENT = 'web-ui';

/** The endpoint for the log: without the query, so a failure reads the same each time. */
const endpointOf = (method: string, path: string): string => `${method} ${path.split('?')[0]}`;

/**
 * `baseUrl` is the bridge's origin (no path). `fetchFn` is SvelteKit's `event.fetch` in
 * routes and a fake in tests.
 */
export function createBridgeApi(baseUrl: string, fetchFn: Fetch): BridgeApi {
  const root = baseUrl.replace(/\/+$/, '') + API_PREFIX;
  // SvelteKit's `event.fetch` adds `Origin: <the UI's own origin>` to every call to another origin
  // (`pnpm dev:ui`: http://localhost:5173). The bridge refuses a POST from any origin but its own
  // (docs/usage/security.md#host-and-origin), so name the bridge itself: this is a server-side
  // call, not a page of another site.
  const origin = new URL(root).origin;

  async function call(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<unknown> {
    let response: Response;
    try {
      response = await fetchFn(`${root}${path}`, {
        method,
        headers: {
          accept: 'application/json',
          origin,
          [CLIENT_HEADER]: UI_CLIENT,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        ...(signal === undefined ? {} : { signal }),
      });
    } catch (cause) {
      // Aborted: the browser gave up, the bridge is fine.
      if (signal?.aborted !== true) {
        warnSparingly(`${endpointOf(method, path)}: not reachable: ${errorMessage(cause)}`);
      }
      error(502, `The bridge is not reachable: ${errorMessage(cause)}`);
    }
    const answer: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const apiError = checkDto(AnyErrorBodySchema, answer);
      if (!apiError.ok) error(response.status, `The bridge answered ${response.status}`);
      const { code, message, details } = apiError.value.error;
      // A config file's invalid setting is not the form field's: editing that can't fix the file.
      const field = code === 'CONFIG_FILE_UNUSABLE' ? undefined : details?.field;
      if (typeof field === 'string') error(response.status, { message, field });
      error(response.status, message);
    }
    return answer;
  }

  async function read<S extends DtoSchema>(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    schema: S,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<DtoOf<S>> {
    const checked = checkDto(schema, await call(method, path, body, signal));
    if (!checked.ok) {
      // Only the field: the message can quote the value, and speech must stay out of the log.
      warnSparingly(`${endpointOf(method, path)}: unexpected answer at ${checked.field}`);
      error(502, `Unexpected answer from the bridge at ${checked.field}: ${checked.message}`);
    }
    return checked.value;
  }

  return {
    status: () => read('GET', '/status', StatusSchema),
    sessions: () => read('GET', '/sessions', SessionListSchema),
    startSession: (request) => read('POST', '/sessions', StartSessionResponseSchema, request),
    endSession: async (id) => {
      await call('POST', `/sessions/end?session=${id}`);
    },
    deleteSession: async (id) => {
      await call('DELETE', `/sessions?session=${id}`);
    },
    clearSpeech: async (session) => {
      await call('DELETE', session === null ? '/speech' : `/speech?session=${session}`);
    },
    config: (view) => read('GET', `/config?view=${view}`, ConfigSchema),
    configOverrides: () => read('GET', '/config/overrides', ConfigOverridesSchema),
    updateConfig: (patch) => read('PUT', '/config', ConfigSchema, patch),
    captureKeys: (keys, capture, signal) =>
      read('POST', '/input/keys', InputCaptureSchema, { keys, capture }, signal),
    addMarker: (label) => read('POST', '/markers', SpeechEntrySchema, { label }),
    speech: (session, { since, limit }) => {
      const query = new URLSearchParams();
      if (since !== null) query.set('since', since);
      if (limit !== null) query.set('limit', limit);
      if (session !== null) query.set('session', String(session));
      return read('GET', `/speech?${query}`, SpeechListSchema);
    },
    openSpeechStream: async (session, lastEventId, signal) => {
      const query = session === null ? '' : `?session=${session}`;
      let response: Response;
      try {
        response = await fetchFn(`${root}/speech/stream${query}`, {
          headers: {
            accept: 'text/event-stream',
            origin,
            [CLIENT_HEADER]: UI_CLIENT,
            ...(lastEventId === null ? {} : { 'last-event-id': lastEventId }),
          },
          signal,
        });
      } catch (cause) {
        if (!signal.aborted) {
          warnSparingly(`GET /speech/stream: not reachable: ${errorMessage(cause)}`);
        }
        error(502, `The bridge is not reachable: ${errorMessage(cause)}`);
      }
      if (!response.ok || response.body === null) {
        warnSparingly(`GET /speech/stream: refused with ${response.status}`);
        // Unread, the body would hold the bridge connection until it is garbage collected, and
        // `EventSource` retries every few seconds while the bridge refuses.
        await response.body?.cancel().catch(() => undefined);
        error(
          response.status === 200 ? 502 : response.status,
          'The speech stream is not available',
        );
      }
      return response;
    },
  };
}
