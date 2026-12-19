import type { BridgeLog } from '../adapters/out/log/bridge-log.js';
import { SpeechEvents } from '../application/support/speech-events.js';
import type { Clock } from '../application/ports/out/clock.js';
import type { EventLoop } from '../application/ports/out/event-loop.js';
import { SessionService } from '../application/services/session-service.js';
import { SpeechService } from '../application/services/speech-service.js';
import { TranscriptService } from '../application/services/transcript-service.js';
import { WaitForSpeechService } from '../application/services/wait-for-speech-service.js';
import type { Config } from '../domain/config/index.js';
import { SpeechLog } from '../domain/speech-log.js';

interface SpeechCoreOptions {
  config: Config;
  clock: Clock;
  eventLoop: EventLoop;
  /** When the bridge started: the run's first `seq` and session id. */
  startedAt: Date;
  log: BridgeLog;
  /** Aborted when the shutdown begins: ends the pending waits. */
  shutdown: AbortSignal;
  /** Gets an error an event listener threw. */
  onListenerError: (error: unknown) => void;
}

export interface SpeechCore {
  events: SpeechEvents;
  speechLog: SpeechLog;
  speech: SpeechService;
  waits: WaitForSpeechService;
  sessions: SessionService;
}

/**
 * The speech log and what works on it: its events, the transcript, recording, waits and
 * sessions. The transcript already listens when this returns.
 */
export function buildSpeech(options: SpeechCoreOptions): SpeechCore {
  const { config, clock, eventLoop, startedAt, log, shutdown } = options;
  const events = new SpeechEvents(options.onListenerError);
  const speechLog = new SpeechLog(
    config.buffer.maxEntries,
    startedAt.getTime(),
    (event) => events.publish(event),
    () => clock.monotonic(),
  );
  new TranscriptService({
    events,
    transcript: log.for('speech-capture', { channel: 'speech' }),
  }).start();
  const speech = new SpeechService({ log: speechLog, events, clock, eventLoop });
  const waits = new WaitForSpeechService({
    log: speechLog,
    events,
    clock,
    eventLoop,
    shutdown,
  });
  const sessions = new SessionService({ log: speechLog, clock, logger: log.for('bridge') });
  return { events, speechLog, speech, waits, sessions };
}
