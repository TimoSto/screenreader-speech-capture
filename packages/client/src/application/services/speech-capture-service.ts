import type { CallOptions } from '../../domain/call-options.js';
import {
  BridgeHttpError,
  BridgeNotReadyError,
  BridgeUnreachableError,
  SpeechTruncatedError,
} from '../../domain/errors.js';
import type { BridgeStatus } from '../../domain/bridge-status.js';
import { duration } from '../../domain/duration.js';
import type { SessionList, StartedSession } from '../../domain/session.js';
import type { SpeechCursor } from '../../domain/speech-cursor.js';
import { isSpeech, type SpeechEntry } from '../../domain/speech-entry.js';
import type { SpeechMatch } from '../../domain/text-match.js';
import type {
  ClearOptions,
  EndSessionOptions,
  FindMarkerOptions,
  GetSpeechOptions,
  GetTextOptions,
  OnSpeechOptions,
  ReadyOptions,
  Recording,
  RecordOptions,
  SilenceOptions,
  SilenceResult,
  SpeechCapture,
  StartSessionOptions,
  WaitOptions,
} from '../ports/in/speech-capture.js';
import type { BridgeApi } from '../ports/out/bridge-api.js';
import type { Clock } from '../ports/out/clock.js';
import { startLiveFeed } from './live-feed.js';
import { MAX_PAGE, SpeechReader } from './speech-reader.js';
import { SpeechWaitService } from './speech-wait-service.js';

interface SpeechCaptureServiceDeps {
  api: BridgeApi;
  clock: Clock;
  /** Shared with the client's recordings of native input. */
  cursor: SpeechCursor;
}

/** How long `waitForReady` waits unless told otherwise. */
const READY_TIMEOUT_MS = 120_000;

/** How often `waitForReady` asks for the status. */
const READY_POLL_MS = 500;

/**
 * {@link SpeechCapture}: the transcript, sessions, markers, cursor and readiness itself, the waits
 * through {@link SpeechWaitService}.
 */
export class SpeechCaptureService implements SpeechCapture {
  readonly #reader: SpeechReader;
  readonly #waits: SpeechWaitService;

  constructor(private readonly deps: SpeechCaptureServiceDeps) {
    this.#reader = new SpeechReader(deps.api);
    this.#waits = new SpeechWaitService({ ...deps, reader: this.#reader });
  }

  cursor(): number {
    return this.deps.cursor.seq;
  }

  setCursor(seq: number): void {
    if (!Number.isSafeInteger(seq) || seq < 0) {
      throw new RangeError(`The cursor must be a seq (an integer >= 0), got ${seq}`);
    }
    this.deps.cursor.moveTo(seq);
  }

  async getSpeech(options: GetSpeechOptions = {}): Promise<SpeechEntry[]> {
    // Read when the call starts, so a cursor move after it doesn't change this read.
    const since = options.since ?? this.cursor();
    const { limit, includeMarkers = false, session, signal } = options;
    if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1)) {
      throw new RangeError(`The limit must be an integer >= 1, got ${limit}`);
    }
    const wanted = (entries: SpeechEntry[]) =>
      includeMarkers ? entries : entries.filter(isSpeech);
    const { entries, truncated } = await this.#reader.fetchSince(since, {
      session,
      signal,
      ...(limit === undefined
        ? {}
        : {
            // Reading stops once there is enough.
            enough: (read: SpeechEntry[]) => wanted(read).length >= limit,
            // A page of nothing but markers that are left out would not help.
            ...(includeMarkers ? { pageSize: Math.min(limit, MAX_PAGE) } : {}),
          }),
    });
    const result = limit === undefined ? wanted(entries) : wanted(entries).slice(0, limit);
    // A transcript with a gap is worse than none: a test would assert on the wrong speech.
    if (truncated && !options.allowTruncated) throw new SpeechTruncatedError(since, result);
    return result;
  }

  async getText(options: GetTextOptions = {}): Promise<string> {
    const entries = await this.getSpeech({
      since: options.since,
      session: options.session,
      allowTruncated: options.allowTruncated,
      signal: options.signal,
    });
    return entries.map((e) => e.text).join(options.separator ?? '\n');
  }

  async clear(options: ClearOptions = {}): Promise<void> {
    if (options.session !== undefined) {
      // One scope: the session goes on and the cursor stays, `seq` only rises.
      await this.deps.api.clear(options.session, { signal: options.signal });
      return;
    }
    await this.deps.api.clear(undefined, { signal: options.signal });
    // seq survives a clear, so everything in the buffer from now on is newer than the clear.
    this.deps.cursor.moveTo(0);
  }

  async startSession(name: string, options: StartSessionOptions = {}): Promise<StartedSession> {
    const session = await this.deps.api.startSession(
      { name, run: options.run },
      { signal: options.signal },
    );
    // Everything after `startSeq` belongs to the session (or a later one).
    this.deps.cursor.moveTo(session.startSeq);
    return session;
  }

  async endSession(options: EndSessionOptions = {}): Promise<boolean> {
    const { session, signal } = options;
    if (session !== undefined && (!Number.isSafeInteger(session) || session < 1)) {
      throw new RangeError(`The session must be an id (an integer >= 1), got ${session}`);
    }
    return this.deps.api.endSession(session, { signal });
  }

  async deleteSession(id: number, options?: CallOptions): Promise<void> {
    await this.deps.api.deleteSession(id, options);
  }

  async sessions(options?: CallOptions): Promise<SessionList> {
    return this.deps.api.listSessions(options);
  }

  async mark(label: string, options?: CallOptions): Promise<SpeechEntry> {
    return this.deps.api.mark(label, options);
  }

  async findMarker(
    label: string,
    options: FindMarkerOptions = {},
  ): Promise<SpeechEntry | undefined> {
    const { session, signal } = options;
    return (await this.deps.api.latestMarker(label, session, { signal })) ?? undefined;
  }

  async status(options?: CallOptions): Promise<BridgeStatus> {
    return this.deps.api.status(options);
  }

  async waitForReady(options: ReadyOptions = {}): Promise<BridgeStatus> {
    const { clock } = this.deps;
    const { signal } = options;
    const timeout = duration('timeout', options.timeout ?? READY_TIMEOUT_MS);
    const deadline = clock.now() + timeout;
    let last: string;
    for (;;) {
      signal?.throwIfAborted();
      try {
        const status = await this.status({ signal });
        if (status.bridge.state === 'ready') return status;
        last = `state is ${status.bridge.state}`;
      } catch (error) {
        signal?.throwIfAborted();
        const starting = error instanceof BridgeHttpError && error.kind === 'unavailable';
        if (!(error instanceof BridgeUnreachableError) && !starting) throw error;
        last = error.message;
      }
      const left = deadline - clock.now();
      if (left <= 0) {
        throw new BridgeNotReadyError(`The bridge was not ready within ${timeout} ms: ${last}`);
      }
      await this.pause(Math.min(READY_POLL_MS, left), signal);
    }
  }

  waitForOutput(match: SpeechMatch, options?: WaitOptions): Promise<SpeechEntry> {
    return this.#waits.waitForOutput(match, options);
  }

  waitForSequence(matches: readonly SpeechMatch[], options?: WaitOptions): Promise<SpeechEntry[]> {
    return this.#waits.waitForSequence(matches, options);
  }

  waitForSilence(options?: SilenceOptions): Promise<SilenceResult> {
    return this.#waits.waitForSilence(options);
  }

  record<T>(fn: () => T | Promise<T>, options?: RecordOptions): Promise<Recording<T>> {
    return this.#waits.record(fn, options);
  }

  onSpeech(listener: (entry: SpeechEntry) => void, options: OnSpeechOptions = {}): () => void {
    return startLiveFeed({ api: this.deps.api }, listener, options);
  }

  /** {@link Clock.sleep} that rejects with the signal's reason. */
  private async pause(ms: number, signal: AbortSignal | undefined): Promise<void> {
    try {
      await this.deps.clock.sleep(ms, signal);
    } catch (error) {
      signal?.throwIfAborted();
      throw error;
    }
  }
}
