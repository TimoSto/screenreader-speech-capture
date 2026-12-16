import { API_LIMITS, type MarkerLevel } from '@screenreader-speech-capture/shared/rules';
import type { SessionFilter } from '../../domain/session.js';
import type { SpeechPage } from '../../domain/speech-buffer.js';
import type { SpeechEntry } from '../../domain/speech-entry.js';
import type { SpeechLog } from '../../domain/speech-log.js';
import type { CapturedSpeech, RecordSpeech } from '../ports/in/record-speech.js';
import {
  type ListOptions,
  type ManageSpeech,
  type WatchListener,
  type WatchOptions,
} from '../ports/in/manage-speech.js';
import type { Clock } from '../ports/out/clock.js';
import type { Pace } from '../ports/out/pace.js';
import type { SpeechEventBus } from '../ports/out/speech-event-bus.js';
import { followLog } from '../support/follow-log.js';
import { intOption } from '../support/int-option.js';

interface SpeechServiceDeps {
  log: SpeechLog;
  /** Only subscribed to: the speech log publishes its own changes. */
  events: Pick<SpeechEventBus, 'subscribe'>;
  clock: Pick<Clock, 'now'>;
  /**
   * A new `pace` for each watch, so a long replay lets other work run (speech capture): the one
   * rule for waits, captures and watches. It applies on top of a reader's own `pace` (backpressure).
   */
  pace: () => Pace;
}

/**
 * Recording, reading, clearing and marking speech: every entry gets its `seq` and `sessionId`
 * from the speech log and `receivedAt` from the clock
 * (docs/implementation/tcp-capture.md#from-line-to-speech-entry).
 */
export class SpeechService implements RecordSpeech, ManageSpeech {
  readonly #deps: SpeechServiceDeps;

  constructor(deps: SpeechServiceDeps) {
    this.#deps = deps;
  }

  record(speech: CapturedSpeech): void {
    this.#deps.log.record({ ...speech, receivedAt: this.#deps.clock.now() });
  }

  list(options: ListOptions = {}): SpeechPage {
    const since = intOption('since', options.since, {
      fallback: 0,
      min: 0,
      max: Number.MAX_SAFE_INTEGER,
    });
    const limit = intOption('limit', options.limit, {
      fallback: API_LIMITS.list.default,
      min: 1,
      max: API_LIMITS.list.max,
    });
    const sessionId = this.#deps.log.resolveFilter(options.session);
    return this.#deps.log.page(since, limit, sessionId);
  }

  watch(since: number | null, listener: WatchListener, options: WatchOptions = {}): () => void {
    const sessionId = this.#deps.log.resolveFilter(options.session);
    const own = this.#deps.pace();
    const reader = options.pace;
    // Both are asked after each entry, and both are waited for: the reader's pause may end without
    // other work having run (`drain` can come before any I/O), so it doesn't replace the yield.
    const pace: Pace = reader
      ? () => {
          const paused = reader();
          const yielded = own();
          if (paused && yielded) return Promise.all([paused, yielded]).then(() => undefined);
          return paused ?? yielded;
        }
      : own;
    return followLog(this.#deps, { since, sessionId, staleSince: 'replay' }, listener, {
      ...options,
      pace,
    });
  }

  clear(filter?: SessionFilter): void {
    this.#deps.log.clear(filter);
  }

  /** The speech log trims the label and refuses an empty or too long one. */
  addMarker(label: string, level?: MarkerLevel): SpeechEntry {
    return this.#deps.log.addMarker(label, this.#deps.clock.now(), level);
  }

  latestMarker(label: string, session?: SessionFilter): SpeechEntry | null {
    const sessionId = this.#deps.log.resolveFilter(session);
    return this.#deps.log.latestMarker(label, sessionId);
  }
}
