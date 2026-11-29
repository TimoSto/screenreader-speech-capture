import type { SpeechEntry } from '../../domain/speech-entry.js';
import type { SpeechLog } from '../../domain/speech-log.js';
import { createSpeechMatcher } from '../../domain/text-match.js';
import {
  WAIT_SEEN_LIMIT,
  WAIT_TIMEOUT_MS,
  type WaitForSpeech,
  type WaitOptions,
  type WaitResult,
} from '../ports/in/wait-for-speech.js';
import type { Clock } from '../ports/out/clock.js';
import type { SpeechEventBus } from '../ports/out/speech-event-bus.js';
import { abortReason, linkSignals } from '../shared/abort.js';
import { followLog, type FollowOptions } from '../shared/follow-log.js';
import { intOption } from '../shared/int-option.js';

interface WaitForSpeechDeps {
  log: Pick<SpeechLog, 'page' | 'headSeq' | 'resolveFilter'>;
  events: SpeechEventBus;
  /** Times the wait out, counting from the end of the look through the buffer. */
  clock: Pick<Clock, 'sleep'>;
  /**
   * A new `pace` for each wait's look through the buffer (see `FollowOptions`), so a long buffer
   * lets speech capture and other requests run in between. Without it, the look is one
   * synchronous block.
   */
  pace?: (() => FollowOptions['pace']) | undefined;
  /** Aborts when the bridge shuts down, with the error pending and later waits get. */
  shutdown: AbortSignal;
}

/** The last {@link WAIT_SEEN_LIMIT} entries pushed, and how many came before them. */
class LastSeen {
  #entries: SpeechEntry[] = [];
  #dropped = 0;

  push(entry: SpeechEntry): void {
    this.#entries.push(entry);
    // Trimmed in batches, so each push stays O(1) on average.
    if (this.#entries.length >= 2 * WAIT_SEEN_LIMIT) this.#trim();
  }

  result(): { seen: SpeechEntry[]; omitted: number } {
    this.#trim();
    return { seen: this.#entries, omitted: this.#dropped };
  }

  #trim(): void {
    const over = this.#entries.length - WAIT_SEEN_LIMIT;
    if (over <= 0) return;
    this.#entries.splice(0, over);
    this.#dropped += over;
  }
}

/**
 * Long-poll for a speech entry (`GET /api/v1/speech/wait`): looks through the buffer after
 * `since`, then follows the new entries, with nothing missed or seen twice in between.
 */
export class WaitForSpeechService implements WaitForSpeech {
  constructor(private readonly deps: WaitForSpeechDeps) {}

  async wait(options: WaitOptions): Promise<WaitResult> {
    this.deps.shutdown.throwIfAborted();
    const { signal } = options;
    const since = intOption('since', options.since, {
      fallback: 0,
      min: 0,
      max: Number.MAX_SAFE_INTEGER,
    });
    const timeoutMs = intOption('timeoutMs', options.timeoutMs, {
      fallback: WAIT_TIMEOUT_MS.default,
      min: 0,
      max: WAIT_TIMEOUT_MS.max,
    });
    const matches = createSpeechMatcher(options);
    const sessionId = this.deps.log.resolveFilter(options.session);
    if (signal?.aborted) throw abortReason(signal);

    return new Promise<WaitResult>((resolve, reject) => {
      const seen = new LastSeen();
      let done = false;
      let stop: (() => void) | undefined;
      /** The client's signal and the shutdown's. */
      const ended = linkSignals(this.deps.shutdown, signal);
      const finish = () => {
        done = true;
        stop?.();
        timer.abort();
        ended.dispose();
      };
      const fail = (error: Error) => {
        finish();
        reject(error);
      };
      const timer = new AbortController();
      // Started once the buffered speech has been looked through, so a short timeout can't cut
      // the paced look short and miss a match.
      const startTimer = () => {
        if (done) return;
        this.deps.clock.sleep(timeoutMs, timer.signal).then(
          () => {
            if (done) return;
            finish();
            resolve({ status: 'timeout', ...seen.result() });
          },
          () => {
            // Ended before the time ran out (a match, an abort, the shutdown).
          },
        );
      };
      ended.signal.addEventListener('abort', () => fail(abortReason(ended.signal)), { once: true });

      const failed = (error: unknown) =>
        fail(error instanceof Error ? error : new Error(String(error)));
      try {
        // A match in the buffer can come before `followLog` returns: `done` covers that.
        stop = followLog(
          this.deps,
          { since, sessionId },
          (event) => {
            if (done || event.type !== 'entry') return;
            seen.push(event.entry);
            if (!matches(event.entry)) return;
            finish();
            resolve({ status: 'matched', entry: event.entry });
          },
          { pace: this.deps.pace?.(), onCaughtUp: startTimer, onError: failed },
        );
        if (done) stop();
      } catch (error) {
        failed(error);
      }
    });
  }
}
