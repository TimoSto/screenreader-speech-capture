import {
  CHECK_CAPTURE,
  CHECK_CHORD,
  LISTEN_TIMEOUT_MS,
  MAX_HEARD,
  QUIET_MS,
  type CheckVia,
  type KeysApi,
  type SessionCheck,
  type SpeechProbe,
} from '#lib/core/setup.js';
import type { StatusApi } from '#lib/core/status.js';
import type { SpeechEntryDto } from '@screenreader-speech-capture/shared';

export type CheckPhase = 'idle' | 'starting' | 'listening' | 'heard' | 'silent' | 'failed';

/** The speech test of the Setup page: does speech reach the bridge? */
export function createVoiceCheckStore(statusApi: StatusApi, probe: SpeechProbe, keysApi: KeysApi) {
  let phase = $state<CheckPhase>('idle');
  let via = $state<CheckVia>('manual');
  let entries = $state.raw<SpeechEntryDto[]>([]);
  let reconnecting = $state(false);
  let failure = $state('');

  /** Counts the runs: answers that belong to an earlier run are ignored. */
  let run = 0;
  /** Ends what the current run has open: its stream or its capture. */
  let close: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  /**
   * Ends the current run: closes its stream or capture, stops its timer and ignores any answer
   * still to come.
   */
  function finish(): void {
    run++;
    clearTimeout(timer);
    close?.();
    close = null;
    reconnecting = false;
  }

  function fail(message: string): void {
    finish();
    phase = 'failed';
    failure = message;
  }

  /** Gives up listening after a while. A lost connection is a failure, not silence. */
  function giveUpListening(): void {
    timer = setTimeout(() => {
      if (reconnecting) {
        fail('The connection to the bridge was lost.');
        return;
      }
      finish();
      phase = 'silent';
    }, LISTEN_TIMEOUT_MS);
  }

  /** Waits for speech someone makes by hand, in any session or outside one. */
  async function listen(mine: number): Promise<void> {
    phase = 'starting';
    let since: number;
    try {
      since = (await statusApi.fetch()).buffer.lastSeq ?? 0;
    } catch {
      if (mine === run) fail('The bridge is not reachable.');
      return;
    }
    if (mine !== run) return;

    phase = 'listening';
    const collected: SpeechEntryDto[] = [];
    // Shown only once the stream is closed: on the bridge's machine the screen reader's own speech
    // about the result would otherwise be collected too.
    const showCollected = (): void => {
      finish();
      entries = collected;
      phase = 'heard';
    };
    close = probe.listen(since, {
      onEntry(entry) {
        if (mine !== run || entry.kind === 'marker') return;
        collected.push(entry);
        clearTimeout(timer);
        if (collected.length >= MAX_HEARD) showCollected();
        else timer = setTimeout(showCollected, QUIET_MS);
      },
      onState(state) {
        if (mine !== run) return;
        if (state !== 'failed') reconnecting = state === 'reconnecting';
        else if (collected.length > 0) showCollected();
        else fail('The speech stream is not available.');
      },
    });
    giveUpListening();
  }

  /** Has the bridge send {@link CHECK_CHORD} and answer with the speech it caused. */
  async function sendKeys(mine: number): Promise<void> {
    phase = 'listening';
    const request = new AbortController();
    close = () => request.abort();
    try {
      const capture = await keysApi.pressAndCapture(CHECK_CHORD, CHECK_CAPTURE, request.signal);
      if (mine !== run) return;
      finish();
      entries = capture.entries.slice(0, MAX_HEARD);
      phase = entries.length > 0 ? 'heard' : 'silent';
    } catch (cause) {
      if (mine === run)
        fail(cause instanceof Error ? cause.message : 'The keys could not be sent.');
    }
  }

  return {
    get phase() {
      return phase;
    },
    get via() {
      return via;
    },
    /** The speech that arrived, oldest first; empty until the test has finished. */
    get entries() {
      return entries;
    },
    get reconnecting() {
      return reconnecting;
    },
    /** Why the check failed. */
    get failure() {
      return failure;
    },

    /** Asks the bridge now: an older status may have missed a session that started since. */
    async checkSession(): Promise<SessionCheck> {
      try {
        return (await statusApi.fetch()).session.current === null ? 'none' : 'running';
      } catch {
        return 'unknown';
      }
    },

    /**
     * Waits for new speech (`manual`), or sends the keys and takes what they cause (`keys`).
     * Replaces a run that is still going.
     */
    async start(how: CheckVia): Promise<void> {
      finish();
      via = how;
      entries = [];
      failure = '';
      await (how === 'manual' ? listen(run) : sendKeys(run));
    },

    /** Stops listening and forgets the result. */
    stop(): void {
      finish();
      phase = 'idle';
      entries = [];
      failure = '';
    },
  };
}
