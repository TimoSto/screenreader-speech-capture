import type { SpeechEntry } from './speech-entry.js';

/** A page of the speech buffer: entries after a given `seq`, oldest first. */
export interface SpeechPage {
  readonly entries: SpeechEntry[];
  /**
   * `true` when entries after `since` are missing: dropped because the buffer was full, or
   * `since` is from another run. A `since` above every `seq` handed out reads from the start.
   */
  readonly truncated: boolean;
  /** `true` when there are more entries after the last one: ask again with its `seq` as `since`. */
  readonly hasMore: boolean;
}

/** Size and `seq` range of the speech buffer, for the status. */
export interface BufferStats {
  readonly size: number;
  readonly maxEntries: number;
  readonly firstSeq: number | null;
  readonly lastSeq: number | null;
}
