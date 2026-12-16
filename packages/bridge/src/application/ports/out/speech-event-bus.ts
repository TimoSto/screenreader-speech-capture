import type { SpeechEvent, SpeechListener } from '../../../domain/speech-event.js';

/**
 * In-process notifications about new entries, clears and sessions (SSE, `wait`, transcript).
 *
 * The contract `followLog` relies on for "nothing missed or sent twice" (with `SeqCursor`):
 * - every event published after `subscribe` returns reaches the listener, in publish order;
 * - nothing reaches it after its unsubscribe function was called.
 *
 * - the listener has the event by the time `publish` returns. Waits and captures decide on what the
 *   log holds and what the bus has delivered at a deadline: a bus that delivered late could answer
 *   `timeout` for an entry that was recorded before it.
 */
export interface SpeechEventBus {
  publish(event: SpeechEvent): void;
  /** Returns a function that removes the listener. */
  subscribe(listener: SpeechListener): () => void;
}
