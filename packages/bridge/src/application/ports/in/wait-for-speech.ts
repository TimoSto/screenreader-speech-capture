import type { SessionFilter } from '../../../domain/session.js';
import type { SpeechEntry } from '../../../domain/speech-entry.js';
import type { TextMatchOptions } from '../../../domain/text-match.js';

export interface WaitOptions extends TextMatchOptions {
  /** Only entries with `seq > since` count, including ones already in the buffer. Default `0`. */
  since?: number | undefined;
  /**
   * Counts from when the speech already buffered has been looked through, so `0` still finds a
   * match there. Default and maximum: `API_LIMITS.wait.timeoutMs`.
   */
  timeoutMs?: number | undefined;
  /**
   * Only this session's entries match (`none`: only those outside sessions). `current` is resolved when the wait starts, so speech of
   * a session started later never matches.
   */
  session?: SessionFilter | undefined;
  /** Aborts the wait, for example when the HTTP client disconnects. */
  signal?: AbortSignal | undefined;
}

/**
 * The outcome of a wait. A timeout is an expected result, not a failure, so it carries its
 * data in a typed shape instead of an error's `details`.
 */
export type WaitResult =
  | { status: 'matched'; entry: SpeechEntry }
  | {
      status: 'timeout';
      /**
       * The last `API_LIMITS.wait.seen` entries seen after `since`, oldest first. A clear during
       * the wait doesn't remove entries from it: they show what the screen reader said while the
       * wait was open.
       */
      seen: SpeechEntry[];
      /** How many entries seen before those were left out. */
      omitted: number;
    };

export interface WaitForSpeech {
  /**
   * Resolves with the first matching speech entry, or with `timeout` when none arrived in
   * time. Rejects with `INVALID_REQUEST` for bad match or range options, `NOT_FOUND` for an
   * unknown session, `SERVICE_UNAVAILABLE` on shutdown, or the signal's reason when aborted.
   */
  wait(options: WaitOptions): Promise<WaitResult>;
}
