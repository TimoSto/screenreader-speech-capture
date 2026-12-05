import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import { LastSeen } from '../../domain/last-seen.js';
import type { SpeechEntry } from '../../domain/speech-entry.js';
import type { SpeechLog } from '../../domain/speech-log.js';
import { createSpeechMatcher } from '../../domain/text-match.js';
import {
  type WaitForSpeech,
  type WaitOptions,
  type WaitResult,
} from '../ports/in/wait-for-speech.js';
import type { Clock } from '../ports/out/clock.js';
import type { SpeechEventBus } from '../ports/out/speech-event-bus.js';
import { abortReason, linkSignals } from '../support/abort.js';
import { followUntil, type FollowOptions } from '../support/follow-log.js';
import { intOption } from '../support/int-option.js';

interface WaitForSpeechServiceDeps {
  log: Pick<SpeechLog, 'page' | 'headSeq' | 'resolveFilter'>;
  events: Pick<SpeechEventBus, 'subscribe'>;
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

/**
 * Long-poll for a speech entry (`GET /api/v1/speech/wait`): looks through the buffer after
 * `since`, then follows the new entries, with nothing missed or seen twice in between.
 */
export class WaitForSpeechService implements WaitForSpeech {
  readonly #deps: WaitForSpeechServiceDeps;

  constructor(deps: WaitForSpeechServiceDeps) {
    this.#deps = deps;
  }

  async wait(options: WaitOptions): Promise<WaitResult> {
    this.#deps.shutdown.throwIfAborted();
    const { signal } = options;
    const since = intOption('since', options.since, {
      fallback: 0,
      min: 0,
      max: Number.MAX_SAFE_INTEGER,
    });
    const timeoutMs = intOption('timeoutMs', options.timeoutMs, {
      fallback: API_LIMITS.wait.timeoutMs.default,
      min: 0,
      max: API_LIMITS.wait.timeoutMs.max,
    });
    const matches = createSpeechMatcher(options);
    const sessionId = this.#deps.log.resolveFilter(options.session);
    if (signal?.aborted) throw abortReason(signal);

    const seen = new LastSeen(API_LIMITS.wait.seen);
    let match: SpeechEntry | undefined;
    /** The client's signal and the shutdown's. */
    const ended = linkSignals(this.#deps.shutdown, signal);
    try {
      await followUntil(
        this.#deps,
        {
          since,
          sessionId,
          signal: ended.signal,
          pace: this.#deps.pace?.(),
          timeLeft: () => timeoutMs,
          // So a short timeout can't cut the paced look through the buffer short and miss a match.
          startTimer: 'caught up',
        },
        (event) => {
          if (event.type !== 'entry') return undefined;
          seen.push(event.entry);
          if (!matches(event.entry)) return undefined;
          match = event.entry;
          return 'done';
        },
      );
    } finally {
      ended.dispose();
    }
    return match ? { status: 'matched', entry: match } : { status: 'timeout', ...seen.result() };
  }
}
