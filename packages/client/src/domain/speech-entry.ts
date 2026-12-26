import type { MarkerLevel } from '@screenreader-speech-capture/shared/rules';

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
  /**
   * `error` for a marker that reports a failure (a failed test), `info` for every other entry,
   * speech included. `info` from a bridge before API 1.37.
   */
  level: MarkerLevel;
}

export const isSpeech = (entry: SpeechEntry): boolean => entry.kind === 'speech';

/**
 * How text output tags a marker: `[error marker]` for one that reports a failure, `[marker]`
 * for the others, `undefined` for speech (or an entry of unknown kind).
 */
export function markerTag(entry: {
  readonly kind?: string | undefined;
  readonly level?: string | undefined;
}): string | undefined {
  if (entry.kind !== 'marker') return undefined;
  return entry.level === 'error' ? '[error marker]' : '[marker]';
}

/**
 * An entry's text as a line of a list shows it, after its `markerTag`. The further lines of a
 * marker are indented, so they don't read as entries of their own.
 */
export function taggedText(entry: {
  readonly kind?: string | undefined;
  readonly level?: string | undefined;
  readonly text: string;
}): string {
  const tag = markerTag(entry);
  const text = entry.text.replace(/\r\n?|\n/g, '\n    ');
  return tag === undefined ? text : `${tag} ${text}`;
}

/**
 * The texts of a recording's entries joined with a space, so an assertion's pattern can span
 * entries (`.` doesn't match the `\n` that `getText` joins with). Empty: nothing was said.
 */
export const speechText = (entries: readonly SpeechEntry[]): string =>
  entries.map((entry) => entry.text).join(' ');

/** The speech of a recording in its three forms, all from the same entries. */
export interface Spoken {
  entries: SpeechEntry[];
  /** One text per entry, in order, trimmed and with runs of whitespace as one space. */
  utterances: string[];
  /** `speechText` of the entries. */
  text: string;
}

/** `entries` as a recording returns them, so that its three forms can't disagree. */
export const spokenIn = (entries: SpeechEntry[]): Spoken => ({
  entries,
  utterances: entries.map((entry) => entry.text.replace(/\s+/g, ' ').trim()),
  text: speechText(entries),
});
