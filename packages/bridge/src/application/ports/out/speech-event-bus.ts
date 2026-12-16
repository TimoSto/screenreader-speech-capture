import type { SpeechEvent, SpeechListener } from '../../../domain/speech-event.js';

/**
 * In-process notifications about new entries, clears and sessions (SSE, `wait`, transcript).
 *
 * The contract `followLog` relies on for "nothing missed or sent twice" (with `SeqCursor`):
 * - every event published after `subscribe` returns reaches the listener, in publish order;
 * - nothing reaches it after its unsubscribe function was called.
 *
 * Delivery is synchronous: the listeners have had the event by the time `publish` returns. Waits
 * and captures that follow the live events rely on it when their time runs out: a bus that delivered
 * late could make them answer without an entry recorded before the deadline. It doesn't cover a
 * paused replay, which skips live events and reads them from the log when it goes on.
 */
export interface SpeechEventBus {
  publish(event: SpeechEvent): void;
  /** Returns a function that removes the listener. */
  subscribe(listener: SpeechListener): () => void;
}
