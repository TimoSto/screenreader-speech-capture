import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import type { SessionRef } from '../../domain/session.js';
import type { SpeechEntry } from '../../domain/speech-entry.js';
import { endOfSpeech, isOtherRun, type SpeechPosition } from '../../domain/speech-position.js';
import type { BridgeApi } from '../ports/out/bridge-api.js';

/** Largest `limit` the bridge accepts for `GET /api/v1/speech`. */
export const MAX_PAGE = API_LIMITS.list.max;

/** Reads of the bridge's buffer, as the speech services need them. */
export class SpeechReader {
  readonly #api: Pick<BridgeApi, 'status' | 'listSpeech'>;

  constructor(api: Pick<BridgeApi, 'status' | 'listSpeech'>) {
    this.#api = api;
  }

  /** Where the bridge's speech ends right now ({@link endOfSpeech}). */
  async end(signal: AbortSignal | undefined): Promise<SpeechPosition> {
    return endOfSpeech(await this.#api.status({ signal }));
  }

  /** Whether the bridge now answers from another run than the one `from` is a position in. */
  async restarted(from: SpeechPosition, signal: AbortSignal | undefined): Promise<boolean> {
    // From 0, everything of any run counts: nothing to ask.
    if (from.run === undefined && from.seq === 0) return false;
    return isOtherRun(from, (await this.#api.status({ signal })).bridge.startedAt);
  }

  /**
   * Every entry with `seq > since` (of `session`, if given), across pages, and whether some of them
   * were already dropped from the bridge's full buffer. With `enough`, paging stops as soon as it
   * returns true for the entries read so far.
   */
  async fetchSince(
    since: number,
    {
      session,
      signal,
      pageSize = MAX_PAGE,
      enough,
    }: {
      session?: SessionRef | undefined;
      signal?: AbortSignal | undefined;
      pageSize?: number;
      enough?: (read: SpeechEntry[]) => boolean;
    },
  ): Promise<{ entries: SpeechEntry[]; truncated: boolean }> {
    const entries: SpeechEntry[] = [];
    let truncated = false;
    let from = since;
    for (;;) {
      signal?.throwIfAborted();
      const page = await this.#api.listSpeech(
        { since: from, limit: pageSize, ...(session === undefined ? {} : { session }) },
        { signal },
      );
      entries.push(...page.entries);
      truncated ||= page.truncated;
      const last = page.entries.at(-1);
      if (!page.hasMore || last === undefined || enough?.(entries)) return { entries, truncated };
      from = last.seq;
    }
  }
}
