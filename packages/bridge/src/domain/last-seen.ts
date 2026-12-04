import type { SpeechEntry } from './speech-entry.js';

/**
 * The last `limit` entries pushed, and how many came before them: what a wait that timed out
 * answers with (docs/usage/http-api.md).
 */
export class LastSeen {
  #entries: SpeechEntry[] = [];
  #dropped = 0;
  readonly #limit: number;

  constructor(limit: number) {
    this.#limit = limit;
  }

  push(entry: SpeechEntry): void {
    this.#entries.push(entry);
    // Trimmed in batches, so each push stays O(1) on average.
    if (this.#entries.length >= 2 * this.#limit) this.#trim();
  }

  result(): { seen: SpeechEntry[]; omitted: number } {
    this.#trim();
    return { seen: this.#entries, omitted: this.#dropped };
  }

  #trim(): void {
    const over = this.#entries.length - this.#limit;
    if (over <= 0) return;
    this.#entries.splice(0, over);
    this.#dropped += over;
  }
}
