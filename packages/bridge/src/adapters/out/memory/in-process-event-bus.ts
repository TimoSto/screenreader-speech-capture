import type { SpeechEventBus } from '../../../application/ports/out/speech-event-bus.js';
import type { SpeechEvent, SpeechListener } from '../../../domain/speech-event.js';

/** Synchronous in-process event bus. A failing listener doesn't stop the others. */
export class InProcessEventBus implements SpeechEventBus {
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

  subscribe(listener: SpeechListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}
