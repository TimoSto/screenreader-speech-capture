import {
  FocusedWindowSchema,
  LatestMarkerSchema,
  InputCaptureSchema,
  InputResultSchema,
  EndSessionResponseSchema,
  SessionListSchema,
  SpeechEntrySchema,
  SpeechListSchema,
  StartSessionResponseSchema,
  StatusSchema,
  type KeysRequestDto,
  type MarkerRequestDto,
  type ClickRequestDto,
  type FocusRequestDto,
  type StartSessionRequestDto,
} from '@screenreader-speech-capture/shared';
import { API_LIMITS, type MarkerLevel } from '@screenreader-speech-capture/shared/rules';
import type {
  BridgeApi,
  CaptureRequest,
  ClickInput,
  InputCapture,
  KeyPress,
  SpeechBatch,
  SpeechFeedEvent,
  SpeechFeedOptions,
} from '../../../application/ports/out/bridge-api.js';
import type { Clock } from '../../../application/ports/out/clock.js';
import type { CallOptions } from '../../../domain/call-options.js';
import { BridgeHttpError } from '../../../domain/errors.js';
import type { BridgeStatus } from '../../../domain/bridge-status.js';
import type { SessionList, SessionRef, StartedSession } from '../../../domain/session.js';
import type { FocusedWindow, BrowserTarget, InputResult } from '../../../domain/native-input.js';
import type { SpeechEntry } from '../../../domain/speech-entry.js';
import {
  BridgeTransport,
  type BridgeTransportOptions,
  type RequestOptions,
} from './bridge-transport.js';
import { httpError } from './http-error.js';
import { captureMs, inputTimeout, sequenceMs } from './input-timeouts.js';
import {
  captureBody,
  clickBody,
  keysBody,
  toEntry,
  toFocusedWindow,
  toInputCapture,
  toInputResult,
  toSession,
  toStatus,
} from './mappers.js';
import { cancellable } from './signals.js';
import { resilientFeed } from './resilient-feed.js';
import { streamSpeech } from './speech-stream.js';

/** Largest `limit` the bridge accepts for `GET /api/v1/speech`. */
const MAX_PAGE = API_LIMITS.list.max;

/**
 * A restarted bridge that never gave out the id. `details.endpoint` (since API 1.28) marks the
 * other `NOT_FOUND`: a bridge without the endpoint.
 */
function isUnknownSession(error: unknown): boolean {
  return (
    error instanceof BridgeHttpError &&
    error.code === 'NOT_FOUND' &&
    error.details?.['endpoint'] === undefined
  );
}

/** {@link BridgeApi} over `fetch` (docs/usage/http-api.md): one method per use of an endpoint. */
export class FetchBridgeApi implements BridgeApi {
  readonly #http: BridgeTransport;
  readonly #clock: Clock;

  constructor(options: BridgeTransportOptions & { clock: Clock }) {
    this.#http = new BridgeTransport(options);
    this.#clock = options.clock;
  }

  status(call?: CallOptions): Promise<BridgeStatus> {
    return cancellable(call, async (cancel) =>
      toStatus(await this.#http.json(StatusSchema, 'GET', '/status', { cancel })),
    );
  }

  async currentSessionId(call?: CallOptions): Promise<number> {
    const { current } = (await this.status(call)).session;
    // What the bridge answers a `session=current` read with.
    if (!current) throw httpError(404, 'NOT_FOUND', 'No session is current');
    return current.id;
  }

  /** Pages through `GET /speech`: the next page starts after the last entry of this one. */
  async *readSpeech(
    query: { since: number; session?: SessionRef | undefined; batchSize?: number | undefined },
    call?: CallOptions,
  ): AsyncGenerator<SpeechBatch> {
    const limit = String(Math.min(query.batchSize ?? MAX_PAGE, MAX_PAGE));
    let since = query.since;
    for (;;) {
      const params = new URLSearchParams({ since: String(since), limit });
      if (query.session !== undefined) params.set('session', String(query.session));
      const page = await cancellable(call, (cancel) =>
        this.#http.json(SpeechListSchema, 'GET', `/speech?${params.toString()}`, { cancel }),
      );
      const entries = page.entries.map(toEntry);
      yield { entries, truncated: page.truncated };
      const last = entries.at(-1);
      if (!page.hasMore || last === undefined) return;
      since = last.seq;
    }
  }

  clear(session?: SessionRef | 'none', call?: CallOptions): Promise<void> {
    return cancellable(call, async (cancel) => {
      const query = session === undefined ? '' : `?session=${encodeURIComponent(String(session))}`;
      await this.#http.send('DELETE', `/speech${query}`, { cancel });
    });
  }

  mark(label: string, level: MarkerLevel, call?: CallOptions): Promise<SpeechEntry> {
    return cancellable(call, async (cancel) => {
      // Only `error` is sent: a bridge before API 1.37 refuses the field.
      const body: MarkerRequestDto = level === 'info' ? { label } : { label, level };
      return toEntry(
        await this.#http.json(SpeechEntrySchema, 'POST', '/markers', { body, cancel }),
      );
    });
  }

  latestMarker(
    label: string,
    session?: SessionRef,
    call?: CallOptions,
  ): Promise<SpeechEntry | null> {
    return cancellable(call, async (cancel) => {
      const query = new URLSearchParams({ label });
      if (session !== undefined) query.set('session', String(session));
      const { marker } = await this.#http.json(
        LatestMarkerSchema,
        'GET',
        `/markers/latest?${query.toString()}`,
        { cancel },
      );
      return marker && toEntry(marker);
    });
  }

  startSession(
    request: { name: string; run?: string | undefined },
    call?: CallOptions,
  ): Promise<StartedSession> {
    return cancellable(call, async (cancel) => {
      const body: StartSessionRequestDto = {
        name: request.name,
        ...(request.run === undefined ? {} : { run: request.run }),
      };
      const started = await this.#http.json(StartSessionResponseSchema, 'POST', '/sessions', {
        body,
        cancel,
      });
      return { ...toSession(started), replaced: started.replaced && toSession(started.replaced) };
    });
  }

  endSession(session?: number, call?: CallOptions): Promise<boolean> {
    return cancellable(call, async (cancel) => {
      if (session === undefined) return this.#endCurrentSession(cancel);
      const path = `/sessions/end?session=${String(session)}`;
      try {
        const response = await this.#http.request('POST', path, { cancel });
        const { ended } = await this.#http.body(EndSessionResponseSchema, response, 'POST', path, {
          cancel,
        });
        return ended !== null;
      } catch (error) {
        if (isUnknownSession(error)) return false;
        throw error;
      }
    });
  }

  async #endCurrentSession(cancel: AbortSignal | undefined): Promise<true> {
    await this.#http.send('POST', '/sessions/end', { cancel });
    return true;
  }

  deleteSession(id: number, call?: CallOptions): Promise<void> {
    return cancellable(call, async (cancel) => {
      await this.#http.send('DELETE', `/sessions?session=${String(id)}`, { cancel });
    });
  }

  click(request: ClickInput, call?: CallOptions): Promise<InputResult> {
    return cancellable(call, (cancel) =>
      this.#input('/input/click', {
        body: clickBody(request),
        cancel,
        timeoutMs: inputTimeout(),
        input: true,
      }),
    );
  }

  pressKeys(request: KeyPress, call?: CallOptions): Promise<InputResult> {
    return cancellable(call, (cancel) =>
      this.#input('/input/keys', {
        body: keysBody(request),
        cancel,
        timeoutMs: inputTimeout(sequenceMs(request)),
        input: true,
      }),
    );
  }

  focusWindow(
    request: { target: BrowserTarget; title?: string | undefined },
    call?: CallOptions,
  ): Promise<FocusedWindow> {
    return cancellable(call, (cancel) => {
      const body: FocusRequestDto = {
        target: request.target,
        ...(request.title === undefined ? {} : { title: request.title }),
      };
      // The bridge also waits while the browser sets its window title.
      return this.#http
        .json(FocusedWindowSchema, 'POST', '/input/focus', {
          body,
          cancel,
          timeoutMs: inputTimeout(API_LIMITS.input.focusTitleWaitMs),
        })
        .then(toFocusedWindow);
    });
  }

  captureClick(
    request: ClickInput & { capture: CaptureRequest },
    call?: CallOptions,
  ): Promise<InputCapture> {
    return cancellable(call, async (cancel) => {
      const body: ClickRequestDto = {
        ...clickBody(request),
        capture: captureBody(request.capture),
      };
      return toInputCapture(
        await this.#http.json(InputCaptureSchema, 'POST', '/input/click', {
          body,
          cancel,
          timeoutMs: inputTimeout(captureMs(request.capture)),
          input: true,
        }),
      );
    });
  }

  captureKeys(
    request: KeyPress & { capture: CaptureRequest },
    call?: CallOptions,
  ): Promise<InputCapture> {
    return cancellable(call, async (cancel) => {
      const body: KeysRequestDto = { ...keysBody(request), capture: captureBody(request.capture) };
      return toInputCapture(
        await this.#http.json(InputCaptureSchema, 'POST', '/input/keys', {
          body,
          cancel,
          timeoutMs: inputTimeout(sequenceMs(request) + captureMs(request.capture)),
          input: true,
        }),
      );
    });
  }

  listSessions(call?: CallOptions): Promise<SessionList> {
    return cancellable(call, async (cancel) => {
      const list = await this.#http.json(SessionListSchema, 'GET', '/sessions', { cancel });
      return { sessions: list.sessions.map(toSession), currentId: list.currentId };
    });
  }

  speechFeed(options: SpeechFeedOptions): AsyncGenerator<SpeechFeedEvent> {
    return resilientFeed(
      (connection) => streamSpeech(this.#http, this.#clock, connection),
      this.#clock,
      options,
    );
  }

  /** An input request without a capture. */
  async #input(path: string, options: RequestOptions): Promise<InputResult> {
    const response = await this.#http.request('POST', path, options);
    return toInputResult(await this.#http.body(InputResultSchema, response, 'POST', path, options));
  }
}
