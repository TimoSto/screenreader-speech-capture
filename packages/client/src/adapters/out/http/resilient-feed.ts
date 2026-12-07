import { toError } from '@screenreader-speech-capture/shared/rules';
import type { SpeechFeedOptions } from '../../../application/ports/out/bridge-api.js';
import type { Clock } from '../../../application/ports/out/clock.js';
import {
  BridgeHttpError,
  ClientConfigError,
  IncompatibleBridgeError,
  type BridgeErrorKind,
} from '../../../domain/errors.js';
import type { SpeechFeedEvent } from '../../../domain/feed-event.js';
import type { Connect } from './speech-stream.js';

/** Reconnect delays: doubling from `MIN` up to `MAX`. */
class Backoff {
  static readonly MIN = 250;
  static readonly MAX = 5000;
  #delay = Backoff.MIN;

  reset(): void {
    this.#delay = Backoff.MIN;
  }

  /** The delay to wait now; the next one is twice as long. */
  next(): number {
    const delay = this.#delay;
    this.#delay = Math.min(delay * 2, Backoff.MAX);
    return delay;
  }
}

/**
 * The port's `speechFeed` over single connections: reconnects with `Last-Event-ID` and backoff, so
 * nothing is lost, also when the connection drops before the first entry (the bridge's `position`
 * event is the cursor then).
 */
export async function* resilientFeed(
  connect: Connect,
  clock: Clock,
  { after, session, signal, onRetry }: SpeechFeedOptions,
): AsyncGenerator<SpeechFeedEvent> {
  const backoff = new Backoff();
  /**
   * The `seq` of the last entry seen, or the stream's `position` before the first one: a
   * reconnect asks the bridge for what came after it.
   */
  let lastEventId = after;

  while (!signal.aborted) {
    const connectedAt = clock.now();
    let lost: Error;
    try {
      const events = connect({
        lastEventId,
        signal,
        ...(session === undefined ? {} : { session }),
      });
      for await (const event of events) {
        if (signal.aborted) return;
        backoff.reset();
        if (event.type === 'position') {
          lastEventId = event.seq;
          continue;
        }
        if (event.type === 'entry') lastEventId = event.entry.seq;
        yield event;
      }
      if (signal.aborted) return;
      lost = new Error('The bridge closed the live feed');
    } catch (error) {
      if (signal.aborted) return;
      if (isFatal(error)) throw error;
      lost = toError(error);
    }
    onRetry?.(lost);
    // A connection that lasted a while was healthy: start over with the shortest delay.
    if (clock.now() - connectedAt >= Backoff.MAX) backoff.reset();
    try {
      await clock.sleep(backoff.next(), signal);
    } catch {
      return; // aborted
    }
  }
}

/** Kinds of a bridge's answer that the next connection would get again. */
const FINAL: ReadonlySet<BridgeErrorKind> = new Set([
  'rejected',
  'not-found',
  'input-disabled',
  'invalid-response',
]);

/** Errors a reconnect can't fix. */
function isFatal(error: unknown): boolean {
  return (
    error instanceof IncompatibleBridgeError ||
    error instanceof ClientConfigError ||
    (error instanceof BridgeHttpError && FINAL.has(error.kind))
  );
}
