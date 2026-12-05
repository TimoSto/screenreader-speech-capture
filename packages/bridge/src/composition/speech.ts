import { firstSeqOfRun } from '@screenreader-speech-capture/shared';
import type { BridgeLog } from '../adapters/out/log/bridge-log.js';
import { InProcessEventBus } from '../adapters/out/memory/in-process-event-bus.js';
import type { Clock } from '../application/ports/out/clock.js';
import { SessionService } from '../application/services/session-service.js';
import { SpeechService } from '../application/services/speech-service.js';
import { TranscriptService } from '../application/services/transcript-service.js';
import { WaitForSpeechService } from '../application/services/wait-for-speech-service.js';
import type { Config } from '../domain/config/index.js';
import { SpeechLog } from '../domain/speech-log.js';
import { replayPace } from './pace.js';

interface SpeechCoreOptions {
  config: Config;
  clock: Clock;
  /** When the bridge started: the run's first `seq` and session id. */
  startedAt: Date;
  log: BridgeLog;
  /** Aborted when the shutdown begins: ends the pending waits. */
  shutdown: AbortSignal;
  /** Gets an error an event listener threw. */
  onListenerError: (error: unknown) => void;
}

export interface SpeechCore {
  events: InProcessEventBus;
  speechLog: SpeechLog;
  speech: SpeechService;
  waits: WaitForSpeechService;
  sessions: SessionService;
}

/**
 * The speech log and what works on it: the event bus, the transcript, recording, waits and
 * sessions. The transcript already listens when this returns.
 */
export function buildSpeech(options: SpeechCoreOptions): SpeechCore {
  const { config, clock, startedAt, log, shutdown } = options;
  const events = new InProcessEventBus(options.onListenerError);
  // `seq` starts at the start time, so it keeps rising across restarts (docs/usage/http-api.md).
  const speechLog = new SpeechLog(
    config.buffer.maxEntries,
    firstSeqOfRun(startedAt.getTime()),
    (event) => events.publish(event),
  );
  new TranscriptService({
    events,
    transcript: log.for('speech-capture', { channel: 'speech' }),
  }).start();
  const speech = new SpeechService({ log: speechLog, events, clock });
  // `pace`: searching a long buffer pauses now and then, so speech capture can run in between
  // (docs/usage/http-api.md, `/speech/wait`).
  const waits = new WaitForSpeechService({
    log: speechLog,
    events,
    clock,
    pace: replayPace,
    shutdown,
  });
  const sessions = new SessionService({ log: speechLog, clock, logger: log.for('bridge') });
  return { events, speechLog, speech, waits, sessions };
}
