import { errorDetail, toError } from '@screenreader-speech-capture/shared/rules';
import { isSpeech, type SpeechEntry } from '../../domain/speech-entry.js';
import type { OnSpeechOptions } from '../ports/in/speech-capture.js';
import type { BridgeApi, SpeechFeedEvent } from '../ports/out/bridge-api.js';

export interface LiveFeedDeps {
  api: Pick<BridgeApi, 'speechFeed'>;
  /** Where a feed that stops for good, or a failing callback, is reported if `onError` can't be. */
  warn: (message: string) => void;
}

type Listener = (entry: SpeechEntry) => void;

/**
 * Starts the live feed (`onSpeech`): it delivers the bridge's feed events to `listener` and the
 * `options` callbacks until unsubscribed, or until an error the feed can't recover from. Returns
 * the unsubscribe function.
 */
export function startLiveFeed(
  deps: LiveFeedDeps,
  listener: Listener,
  options: OnSpeechOptions = {},
): () => void {
  const controller = new AbortController();
  void new LiveFeed(deps, listener, options, controller.signal).run();
  return () => controller.abort();
}

/** One subscription: dispatches the feed's events to the listener and callbacks. */
class LiveFeed {
  readonly #deps: LiveFeedDeps;
  readonly #listener: Listener;
  readonly #options: OnSpeechOptions;
  readonly #signal: AbortSignal;
  /** A callback can fail on every entry: one warning must do. */
  #warnedOfCallback = false;

  constructor(
    deps: LiveFeedDeps,
    listener: Listener,
    options: OnSpeechOptions,
    signal: AbortSignal,
  ) {
    this.#deps = deps;
    this.#listener = listener;
    this.#options = options;
    this.#signal = signal;
  }

  /** Runs until `signal` aborts or a fatal error. Never rejects. */
  async run(): Promise<void> {
    const signal = this.#signal;
    try {
      const events = this.#deps.api.speechFeed({
        after: this.#options.since ?? null,
        signal,
        onRetry: (error) => this.#report(error, true),
      });
      for await (const event of events) this.#dispatch(event);
    } catch (error) {
      this.#report(error, false);
    }
  }

  #dispatch(event: SpeechFeedEvent): void {
    const options = this.#options;
    switch (event.type) {
      case 'entry': {
        const { entry } = event;
        if (options.includeMarkers || isSpeech(entry)) this.#notify(() => this.#listener(entry));
        break;
      }
      case 'session': {
        const { session } = event;
        this.#notify(() => options.onSession?.(session));
        break;
      }
      case 'clear':
        this.#notify(() => options.onClear?.());
        break;
      case 'truncated':
        this.#notify(() => options.onTruncated?.());
        break;
    }
  }

  /** Runs a user callback; its failure is reported and the feed goes on. */
  #notify(callback: () => unknown): void {
    guard(callback, (error) => this.#callbackFailed(error));
  }

  /** To `onError` while subscribed; otherwise one warning, so that no first failure disappears. */
  #callbackFailed(error: unknown): void {
    if (this.#options.onError !== undefined && !this.#signal.aborted) {
      this.#report(error, true);
      return;
    }
    if (this.#warnedOfCallback) return;
    this.#warnedOfCallback = true;
    this.#deps.warn(
      'an onSpeech callback failed (further failures of this subscription are not shown; ' +
        'onError receives them while subscribed): ' +
        errorDetail(error),
    );
  }

  #report(error: unknown, retrying: boolean): void {
    if (this.#signal.aborted) return;
    if (!retrying && this.#options.onError === undefined) {
      this.#deps.warn(`the live speech feed stopped: ${toError(error).message}`);
      return;
    }
    guard(
      () => this.#options.onError?.(toError(error), { retrying }),
      () => {
        // An onError that fails has nowhere left to report to.
      },
    );
  }
}

/**
 * Calls `callback` and hands its failure to `failed`: what it throws, or what its promise rejects
 * with (an `async` function passes as a callback that returns nothing, and a rejection nobody
 * handles ends the process). The promise isn't awaited.
 */
function guard(callback: () => unknown, failed: (error: unknown) => void): void {
  try {
    Promise.resolve(callback()).catch(failed);
  } catch (error) {
    failed(error);
  }
}
