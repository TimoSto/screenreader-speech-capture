/** One recorded speech entry or marker (docs/usage/http-api.md#data-model). */
export interface SpeechEntry {
  /**
   * Increasing sequence number, the entry's ID: survives a clear and keeps rising across bridge
   * restarts.
   * The client's cursor and every `since` are seq values (docs/usage/client.md#the-cursor).
   */
  seq: number;
  kind: 'speech' | 'marker';
  /** What was spoken, or the marker's label. */
  text: string;
  /** ISO 8601, UTC, on the bridge's clock. */
  receivedAt: string;
  source: 'tcp' | 'api';
  /** Header (`voice=<id>`) of the sending voice, `null` if not set or for markers. */
  voice: string | null;
  /** TCP connection that delivered it, `null` for markers. */
  connectionId: number | null;
  /** The session that was current when it was recorded, `null` outside any session. */
  sessionId: number | null;
}

/** One page of `GET /api/v1/speech`. */
export interface SpeechPage {
  entries: SpeechEntry[];
  /** Entries after `since` are missing: a full buffer, or `since` is from another run. */
  truncated: boolean;
  /** More entries follow: ask again with the last entry's `seq` as `since`. */
  hasMore: boolean;
}

export const isSpeech = (entry: SpeechEntry): boolean => entry.kind === 'speech';

/**
 * The texts of a recording's entries joined with a space, so an assertion's pattern can span
 * entries (`.` doesn't match the `\n` that `getText` joins with). Empty: nothing was said.
 */
export const speechText = (entries: readonly SpeechEntry[]): string =>
  entries.map((entry) => entry.text).join(' ');
