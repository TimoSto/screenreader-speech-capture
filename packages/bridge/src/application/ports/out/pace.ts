/**
 * Called after each entry a replay (or a look through the buffer) has read: a promise pauses it
 * until it resolves, `undefined` goes on.
 *
 * The composition root gives the services a factory, `() => Pace`, which they ask for a new one per
 * replay, so each counts its own entries. The pauses of those must let other work run (speech
 * capture, other requests): a promise that resolves without an event loop turn isn't enough.
 */
export type Pace = () => Promise<void> | undefined;
