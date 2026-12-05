import type { SpeechEntry } from '../../domain/speech-entry.js';
import type { BridgeApi } from '../ports/out/bridge-api.js';
import type { Clock } from '../ports/out/clock.js';

export interface FollowSpeechDeps {
  api: Pick<BridgeApi, 'speechFeed'>;
  clock: Clock;
}

/**
 * Reads the live feed from `since` and hands each entry to `onEntry` until it returns a result,
 * or the timer (first set to `ms`, `onEntry` may set it again) runs out: then `undefined`.
 * `onTruncated`: a reconnect's replay found entries already dropped from the bridge's buffer.
 * Rejects with the reason when `from.signal` aborts.
 */
export async function followSpeech<T>(
  deps: FollowSpeechDeps,
  from: { since: number; session?: number | undefined; signal?: AbortSignal | undefined },
  ms: number,
  onEntry: (entry: SpeechEntry, timer: Timer) => T | undefined,
  onTruncated?: () => void,
): Promise<T | undefined> {
  const { clock } = deps;
  const { signal } = from;
  signal?.throwIfAborted();
  const feed = new AbortController();
  const giveUp = () => feed.abort();
  signal?.addEventListener('abort', giveUp, { once: true });
  const timer = new Timer(clock, () => feed.abort());
  timer.set(ms);
  try {
    const events = deps.api.speechFeed({
      after: from.since,
      session: from.session,
      signal: feed.signal,
    });
    for await (const event of events) {
      if (event.type === 'truncated') onTruncated?.();
      if (event.type === 'entry') {
        const result = onEntry(event.entry, timer);
        if (result !== undefined) return result;
      }
    }
    signal?.throwIfAborted();
    return undefined; // the timer ran out
  } finally {
    timer.stop();
    feed.abort();
    signal?.removeEventListener('abort', giveUp);
  }
}

/** A timeout that can be set again: the last {@link set} wins. */
export class Timer {
  #controller: AbortController | undefined;

  readonly #clock: Clock;
  readonly #onTimeout: () => void;

  constructor(clock: Clock, onTimeout: () => void) {
    this.#clock = clock;
    this.#onTimeout = onTimeout;
  }

  /** Calls `onTimeout` in `ms` (now if `ms <= 0`), unless set again or stopped before. */
  set(ms: number): void {
    this.stop();
    const controller = new AbortController();
    this.#controller = controller;
    this.#clock.sleep(Math.max(0, ms), controller.signal).then(this.#onTimeout, () => {
      // stopped or set again
    });
  }

  stop(): void {
    this.#controller?.abort();
  }
}
