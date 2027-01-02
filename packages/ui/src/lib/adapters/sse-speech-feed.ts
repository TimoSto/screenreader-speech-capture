import {
  checkDto,
  SpeechEntrySchema,
  type SpeechEntryDto,
  type StreamEventName,
} from '@screenreader-speech-capture/shared';
import type { RouteAnswers } from '#lib/core/routes.js';
import type { SessionScope } from '#lib/core/sessions.js';
import type { SpeechProbe, SpeechProbeHandlers } from '#lib/core/setup.js';
import type { SpeechFeed, SpeechFeedHandlers } from '#lib/core/speech.js';
import { routeJson } from './route-request.js';

/** Entries read per request when an ended session is read page by page. */
const PAGE_SIZE = 1000;

/**
 * How long entries of a stream are collected before they are passed on. A replay brings thousands
 * of them one by one, and showing each on its own lays out the whole table every time.
 */
const BATCH_MS = 50;

/** `addEventListener` for the bridge's stream events. */
const on = (source: EventSource, name: StreamEventName, listener: (event: Event) => void): void =>
  source.addEventListener(name, listener);

/**
 * Reads the speech of a scope through the UI's own routes (`urls` include the base path):
 * - A live scope is followed on the stream relay from `since` (0), so the bridge replays the
 *   buffer first. `EventSource` reconnects by itself and sends `Last-Event-ID`, so a drop only
 *   shows as `reconnecting` and the missed entries are replayed. A refused stream shows as
 *   `failed`. Its entries are passed on in batches (`BATCH_MS`).
 * - An ended session never gets new entries: it is read page by page, once, without a stream.
 */
export class SseSpeechFeed implements SpeechFeed, SpeechProbe {
  readonly #streamUrl: string;
  readonly #speechUrl: string;

  constructor(streamUrl: string, speechUrl: string) {
    this.#streamUrl = streamUrl;
    this.#speechUrl = speechUrl;
  }

  open(scope: SessionScope, live: boolean, handlers: SpeechFeedHandlers, since = 0): () => void {
    handlers.onState('connecting');
    return live ? this.#follow(scope, since, handlers) : this.#read(scope, since, handlers);
  }

  listen(since: number, handlers: SpeechProbeHandlers): () => void {
    // Without `session`, the stream carries the speech of every scope.
    const source = this.#stream(`since=${since}`, (entry) => handlers.onEntry(entry));
    this.#report(source, (state) => handlers.onState(state));
    return () => source.close();
  }

  #follow(scope: SessionScope, since: number, handlers: SpeechFeedHandlers): () => void {
    let batch: SpeechEntryDto[] = [];
    // Not an animation frame: those stop in a background tab, and the entries would pile up.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const takeBatch = (): SpeechEntryDto[] => {
      clearTimeout(timer);
      timer = undefined;
      const taken = batch;
      batch = [];
      return taken;
    };
    const flush = (): void => {
      const entries = takeBatch();
      if (entries.length > 0) handlers.onEntries(entries);
    };

    const query = `session=${encodeURIComponent(String(scope))}&since=${since}`;
    const source = this.#stream(query, (entry) => {
      batch.push(entry);
      timer ??= setTimeout(flush, BATCH_MS);
    });
    this.#report(source, (state) => handlers.onState(state));
    on(source, 'clear', () => {
      takeBatch(); // wiped before it was shown
      handlers.onClear();
    });
    on(source, 'truncated', () => {
      flush(); // the gap comes after these
      handlers.onTruncated();
    });
    return () => {
      takeBatch();
      source.close();
    };
  }

  #report(source: EventSource, onState: (state: 'live' | 'reconnecting' | 'failed') => void): void {
    source.onopen = () => onState('live');
    // Closed: the route refused the stream, and `EventSource` won't try again.
    source.onerror = () =>
      onState(source.readyState === EventSource.CLOSED ? 'failed' : 'reconnecting');
  }

  #stream(query: string, onEntry: (entry: SpeechEntryDto) => void): EventSource {
    const source = new EventSource(`${this.#streamUrl}?${query}`);
    on(source, 'entry', (event) => {
      let data: unknown;
      try {
        data = JSON.parse((event as MessageEvent<string>).data);
      } catch {
        return;
      }
      // The one check left in the browser: the BFF relays the stream as it is, unchecked.
      const checked = checkDto(SpeechEntrySchema, data);
      if (checked.ok) onEntry(checked.value);
    });
    return source;
  }

  #read(scope: SessionScope, from: number, handlers: SpeechFeedHandlers): () => void {
    const abort = new AbortController();
    const load = async (): Promise<void> => {
      let since = from;
      for (;;) {
        const query = new URLSearchParams({
          session: String(scope),
          since: String(since),
          limit: String(PAGE_SIZE),
        });
        const { entries, hasMore, truncated } = await routeJson<RouteAnswers['GET /api/speech']>(
          `${this.#speechUrl}?${query}`,
          {
            signal: abort.signal,
          },
        );
        // The gap comes before this page: entries between it and `since` left the buffer.
        if (truncated) handlers.onTruncated();
        handlers.onEntries(entries);
        const last = entries.at(-1);
        if (!hasMore || last === undefined) return;
        since = last.seq;
      }
    };
    load().then(
      () => handlers.onState('ended'),
      () => {
        if (!abort.signal.aborted) handlers.onState('failed');
      },
    );
    return () => abort.abort();
  }
}
