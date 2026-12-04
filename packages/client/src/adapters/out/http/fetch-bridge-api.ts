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
import type {
  BridgeApi,
  CaptureRequest,
  ClickInput,
  InputCapture,
  KeyPress,
  SpeechFeedOptions,
  SpeechPage,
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
import type { SpeechFeedEvent } from '../../../domain/feed-event.js';
import type { SpeechEntry } from '../../../domain/speech-entry.js';
import {
  BridgeTransport,
  type BridgeTransportOptions,
  type RequestOptions,
} from './bridge-transport.js';
import { API_SINCE } from './api-features.js';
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
import {
  activeSession,
  CAPTURE_NEEDS,
  checkKeyGuard,
  dropUnknownMark,
  INPUT_NEEDS,
  keyNeeds,
  refusesParameter,
} from './older-bridges.js';
import { cancellable } from './signals.js';
import { resilientFeed } from './resilient-feed.js';
import { streamSpeech } from './speech-stream.js';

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
      toStatus(
        await this.#http.json(StatusSchema, 'GET', '/status', {
          cancel,
          needs: { answer: API_SINCE.inputStatus },
        }),
      ),
    );
  }

  listSpeech(
    query: { since: number; limit?: number; session?: SessionRef },
    call?: CallOptions,
  ): Promise<SpeechPage> {
    return cancellable(call, async (cancel) => {
      const params = new URLSearchParams({ since: String(query.since) });
      if (query.limit !== undefined) params.set('limit', String(query.limit));
      if (query.session !== undefined) params.set('session', String(query.session));
      const page = await this.#http.json(SpeechListSchema, 'GET', `/speech?${params.toString()}`, {
        cancel,
        needs: { fields: activeSession(query.session) },
      });
      return {
        entries: page.entries.map(toEntry),
        truncated: page.truncated,
        hasMore: page.hasMore,
      };
    });
  }

  clear(session?: SessionRef | 'none', call?: CallOptions): Promise<void> {
    return cancellable(call, async (cancel) => {
      const query = session === undefined ? '' : `?session=${encodeURIComponent(String(session))}`;
      await this.#http.request('DELETE', `/speech${query}`, {
        cancel,
        needs: { fields: activeSession(session) },
      });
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
        { cancel, needs: { endpoint: API_SINCE.latestMarker, fields: activeSession(session) } },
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
        needs: { endpoint: API_SINCE.sessions, answer: API_SINCE.replacedSession },
      });
      return { ...toSession(started), replaced: started.replaced && toSession(started.replaced) };
    });
  }

  endSession(session?: number, call?: CallOptions): Promise<boolean> {
    return cancellable(call, async (cancel) => {
      if (session === undefined) return this.endCurrentSession(cancel);
      // A bridge before API 1.25 ignores the id and ends whatever is current: look before asking.
      if ((await this.listSessions({ signal: cancel })).currentId !== session) return false;
      const path = `/sessions/end?session=${String(session)}`;
      try {
        const response = await this.#http.request('POST', path, { cancel });
        // A bridge that ignores the parameter answers as without it: the current session has ended.
        if (response.status === 204) return true;
        const { ended } = await this.#http.body(EndSessionResponseSchema, response, 'POST', path, {
          cancel,
        });
        return ended !== null;
      } catch (error) {
        if (!(error instanceof BridgeHttpError)) throw error;
        // A restarted bridge that never gave out the id.
        if (error.status === 404) return false;
        // API 1.25 and 1.26 refuse the parameter. The session was current a moment ago.
        if (refusesParameter(error)) return this.endCurrentSession(cancel);
        throw error;
      }
    });
  }

  private async endCurrentSession(cancel: AbortSignal | undefined): Promise<true> {
    await this.#http.request('POST', '/sessions/end', { cancel });
    return true;
  }

  deleteSession(id: number, call?: CallOptions): Promise<void> {
    return cancellable(call, async (cancel) => {
      await this.#http.request('DELETE', `/sessions?session=${String(id)}`, {
        cancel,
        needs: { endpoint: API_SINCE.deleteSession },
      });
    });
  }

  click(request: ClickInput, call?: CallOptions): Promise<InputResult> {
    return cancellable(call, async (cancel) =>
      this.input('/input/click', {
        body: clickBody(await this.forBridge(request, cancel)),
        cancel,
        timeoutMs: inputTimeout(),
        input: true,
        needs: INPUT_NEEDS,
      }),
    );
  }

  pressKeys(request: KeyPress, call?: CallOptions): Promise<InputResult> {
    return cancellable(call, async (cancel) => {
      const sendable = await this.forBridge(request, cancel);
      return this.input('/input/keys', {
        body: keysBody(sendable),
        cancel,
        timeoutMs: inputTimeout(sequenceMs(request)),
        input: true,
        needs: keyNeeds(INPUT_NEEDS, request.keys),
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
          needs: { endpoint: API_SINCE.focusWindow },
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
        ...clickBody(await this.forBridge(request, cancel)),
        capture: captureBody(request.capture),
      };
      return toInputCapture(
        await this.#http.json(InputCaptureSchema, 'POST', '/input/click', {
          body,
          cancel,
          timeoutMs: inputTimeout(captureMs(request.capture)),
          input: true,
          needs: CAPTURE_NEEDS,
        }),
      );
    });
  }

  captureKeys(
    request: KeyPress & { capture: CaptureRequest },
    call?: CallOptions,
  ): Promise<InputCapture> {
    return cancellable(call, async (cancel) => {
      const sendable = await this.forBridge(request, cancel);
      const body: KeysRequestDto = { ...keysBody(sendable), capture: captureBody(request.capture) };
      return toInputCapture(
        await this.#http.json(InputCaptureSchema, 'POST', '/input/keys', {
          body,
          cancel,
          timeoutMs: inputTimeout(sequenceMs(request) + captureMs(request.capture)),
          input: true,
          needs: keyNeeds(CAPTURE_NEEDS, request.keys),
        }),
      );
    });
  }

  listSessions(call?: CallOptions): Promise<SessionList> {
    return cancellable(call, async (cancel) => {
      const list = await this.#http.json(SessionListSchema, 'GET', '/sessions', {
        cancel,
        needs: { endpoint: API_SINCE.sessions, answer: API_SINCE.outsideEntries },
      });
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
  private async forBridge<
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
  private async input(path: string, options: RequestOptions): Promise<InputResult> {
    const response = await this.#http.request('POST', path, options);
    // A bridge before API 1.31 answers without a body.
    if (response.status === 204) return {};
    return toInputResult(await this.#http.body(InputResultSchema, response, 'POST', path, options));
  }
}
