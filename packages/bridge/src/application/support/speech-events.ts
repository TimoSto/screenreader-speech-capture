import type { SpeechEvent, SpeechListener } from '../../domain/speech-event.js';

/**
 * Hands what the speech log reports (entries, clears, sessions) to who follows it: SSE, waits,
 * captures and the transcript. Part of the core, not a port: waits and captures need the delivery to
 * be done when `publish` returns, so nothing outside the process could stand in for it
 * (docs/implementation/decisions.md#speech-events-are-part-of-the-core).
 *
 * What `followLog` relies on for "nothing missed or sent twice" (with `SeqCursor`):
 * - every event published after `subscribe` returns reaches the listener, in publish order, before
 *   `publish` returns;
 * - nothing reaches it after its unsubscribe function was called;
 * - a listener that throws stops neither `publish` nor the other listeners.
 */
export class SpeechEvents {
  readonly #listeners = new Set<SpeechListener>();

  readonly #onListenerError: (error: unknown) => void;

  constructor(onListenerError: (error: unknown) => void = () => {}) {
    this.#onListenerError = onListenerError;
  }

  publish(event: SpeechEvent): void {
    // A copy: a listener added meanwhile gets only later events. One removed meanwhile gets nothing.
    for (const listener of [...this.#listeners]) {
      if (!this.#listeners.has(listener)) continue;
      try {
        listener(event);
      } catch (error) {
        this.#onListenerError(error);
      }
    }
  }

  /** Returns a function that removes the listener. */
  subscribe(listener: SpeechListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}
