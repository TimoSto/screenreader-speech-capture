import type { SessionRef } from '../../domain/session.js';
import type { SpeechEntry } from '../../domain/speech-entry.js';
import { endOfSpeech, isOtherRun, type SpeechPosition } from '../../domain/speech-position.js';
import type { BridgeApi } from '../ports/out/bridge-api.js';

/** Reads of the bridge's buffer, as the speech services need them. */
export class SpeechReader {
  readonly #api: Pick<BridgeApi, 'status' | 'readSpeech'>;

  constructor(api: Pick<BridgeApi, 'status' | 'readSpeech'>) {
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
   * Every entry with `seq > since` (of `session`, if given), and whether some of them were already
   * dropped from the bridge's full buffer. With `enough`, reading stops as soon as it returns true
   * for the entries read so far; `batchSize` caps each read.
   */
  async fetchSince(
    since: number,
    {
      session,
      signal,
      batchSize,
      enough,
    }: {
      session?: SessionRef | undefined;
      signal?: AbortSignal | undefined;
      batchSize?: number | undefined;
      enough?: (read: SpeechEntry[]) => boolean;
    },
  ): Promise<{ entries: SpeechEntry[]; truncated: boolean }> {
    const entries: SpeechEntry[] = [];
    let truncated = false;
    signal?.throwIfAborted();
    for await (const batch of this.#api.readSpeech({ since, session, batchSize }, { signal })) {
      entries.push(...batch.entries);
      truncated ||= batch.truncated;
      if (enough?.(entries)) break;
      signal?.throwIfAborted();
    }
    return { entries, truncated };
  }
}
