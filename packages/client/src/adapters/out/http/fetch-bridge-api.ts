import {
  API_VERSION_HEADER,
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
import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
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
import type {
  FocusedWindow,
  ExpectedTarget,
  BrowserTarget,
  InputResult,
} from '../../../domain/native-input.js';
import type { SpeechEntry } from '../../../domain/speech-entry.js';
import {
  BridgeTransport,
  type BridgeTransportOptions,
  type RequestOptions,
} from './bridge-transport.js';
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
import { checkKeyGuard, dropUnknownMark } from './older-bridges.js';
import { cancellable } from './signals.js';
import { resilientFeed } from './resilient-feed.js';
import { streamSpeech } from './speech-stream.js';

/** Largest `limit` the bridge accepts for `GET /api/v1/speech`. */
const MAX_PAGE = API_LIMITS.list.max;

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
      await this.#http.request('DELETE', `/speech${query}`, { cancel });
    });
  }

  mark(label: string, call?: CallOptions): Promise<SpeechEntry> {
    return cancellable(call, async (cancel) => {
      const body: MarkerRequestDto = { label };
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
        // A restarted bridge that never gave out the id.
        if (error instanceof BridgeHttpError && error.status === 404) return false;
        throw error;
      }
    });
  }

  async #endCurrentSession(cancel: AbortSignal | undefined): Promise<true> {
    await this.#http.request('POST', '/sessions/end', { cancel });
    return true;
  }

  deleteSession(id: number, call?: CallOptions): Promise<void> {
    return cancellable(call, async (cancel) => {
      await this.#http.request('DELETE', `/sessions?session=${String(id)}`, { cancel });
    });
  }

  click(request: ClickInput, call?: CallOptions): Promise<InputResult> {
    return cancellable(call, async (cancel) =>
      this.#input('/input/click', {
        body: clickBody(await this.#forBridge(request, cancel)),
        cancel,
        timeoutMs: inputTimeout(),
        input: true,
      }),
    );
  }

  pressKeys(request: KeyPress, call?: CallOptions): Promise<InputResult> {
    return cancellable(call, async (cancel) => {
      const sendable = await this.#forBridge(request, cancel);
      return this.#input('/input/keys', {
        body: keysBody(sendable),
        cancel,
        timeoutMs: inputTimeout(sequenceMs(request)),
        input: true,
      });
    });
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
      // Up to 2 s on the bridge while the browser sets its window title.
      return this.#http
        .json(FocusedWindowSchema, 'POST', '/input/focus', {
          body,
          cancel,
          timeoutMs: inputTimeout(2000),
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
        ...clickBody(await this.#forBridge(request, cancel)),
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
      const sendable = await this.#forBridge(request, cancel);
      const body: KeysRequestDto = { ...keysBody(sendable), capture: captureBody(request.capture) };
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
      (connection) => streamSpeech(this.#http, connection),
      this.#clock,
      options,
    );
  }

  /**
   * The input request as the bridge can take it, asked before anything is sent, and only for a
   * request that depends on the bridge's version: rejects keys with an `expectedTarget` that the
   * bridge doesn't know, and leaves out a `mark: false` it would refuse.
   */
  async #forBridge<
    T extends { mark?: boolean | undefined; expectedTarget?: ExpectedTarget | undefined },
  >(request: T, cancel: AbortSignal | undefined): Promise<T> {
    const guarded = request.expectedTarget !== undefined;
    if (!guarded && request.mark !== false) return request;
    const response = await this.#http.request('GET', '/status', { cancel });
    // Only the header is needed.
    const bridge = response.headers.get(API_VERSION_HEADER);
    await response.body?.cancel();
    if (guarded) checkKeyGuard(bridge);
    return request.mark === false ? dropUnknownMark(request, bridge) : request;
  }

  /** An input request without a capture. */
  async #input(path: string, options: RequestOptions): Promise<InputResult> {
    const response = await this.#http.request('POST', path, options);
    return toInputResult(await this.#http.body(InputResultSchema, response, 'POST', path, options));
  }
}
