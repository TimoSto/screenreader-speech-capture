import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import { CaptureWindow, SettleWindow, settleEnds } from '../../domain/capture-window.js';
import type { SpeechLog } from '../../domain/speech-log.js';
import {
  type CaptureInput,
  type CaptureOptions,
  type CaptureRequest,
  type InputCaptureResult,
} from '../ports/in/capture-input.js';
import type { WatchEvent } from '../ports/in/manage-speech.js';
import type { ClickRequest, PressKeysRequest, SentInput } from '../ports/in/send-native-input.js';
import type { Clock } from '../ports/out/clock.js';
import type { HookedNativeInput, InputHooks } from '../contracts/hooked-native-input.js';
import type { EventLoop } from '../ports/out/event-loop.js';
import type { SpeechEvents } from '../support/speech-events.js';
import { abortReason, linkSignals } from '../support/abort.js';
import { followUntil, type UntilStep } from '../support/follow-log.js';
import { intOption } from '../support/int-option.js';

interface InputCaptureServiceDeps {
  input: HookedNativeInput;
  log: Pick<SpeechLog, 'page' | 'headSeq' | 'isAhead' | 'lastSpeechTick'>;
  events: Pick<SpeechEvents, 'subscribe'>;
  clock: Clock;
  /** Gets a turn now and then while a lot of speech is read from the log (`followLog`). */
  eventLoop: EventLoop;
  /** Aborts when the bridge shuts down, with the error pending and later captures get. */
  shutdown: AbortSignal;
}

type Options = Required<{ [K in keyof CaptureOptions]: number }>;

function parseOptions(options: CaptureOptions): Options {
  const { quietForMs, firstWithinMs, timeoutMs, settleMs } = API_LIMITS.capture;
  const ms = (
    field: keyof CaptureOptions,
    limits: { default: number; max: number; min?: number },
  ): number =>
    intOption(`capture.${field}`, options[field], {
      fallback: limits.default,
      min: limits.min ?? 0,
      max: limits.max,
    });
  return {
    quietForMs: ms('quietForMs', quietForMs),
    firstWithinMs: ms('firstWithinMs', firstWithinMs),
    timeoutMs: ms('timeoutMs', timeoutMs),
    settleMs: ms('settleMs', settleMs),
  };
}

/**
 * Native input that records the speech it causes
 * (docs/usage/native-input.md#capturing-the-speech-an-input-causes). The start `seq` is read in the
 * input queue right before the input is sent, after the input's marker, so no speech that arrived
 * before the input gets into the capture. Input requested later is not held back, and its speech
 * does. Silence is timed from the entries' `receivedTick` (the bridge's monotonic clock), not from
 * when a client got them.
 */
export class InputCaptureService implements CaptureInput {
  readonly #deps: InputCaptureServiceDeps;

  constructor(deps: InputCaptureServiceDeps) {
    this.#deps = deps;
  }

  click({ capture, signal, ...request }: ClickRequest & CaptureRequest) {
    return this.#run(capture, signal, (stop, hooks) =>
      this.#deps.input.click({ ...request, signal: stop }, hooks),
    );
  }

  pressKeys({ capture, signal, ...request }: PressKeysRequest & CaptureRequest) {
    return this.#run(capture, signal, (stop, hooks) =>
      this.#deps.input.pressKeys({ ...request, signal: stop }, hooks),
    );
  }

  async #run(
    capture: CaptureOptions,
    signal: AbortSignal | undefined,
    send: (signal: AbortSignal, hooks: InputHooks) => Promise<SentInput>,
  ): Promise<InputCaptureResult> {
    this.#deps.shutdown.throwIfAborted();
    const options = parseOptions(capture);
    if (signal?.aborted) throw abortReason(signal);
    const stop = linkSignals(this.#deps.shutdown, signal);
    try {
      let startSeq = 0;
      const sent = await send(stop.signal, {
        ...this.#settleHooks(options, stop.signal),
        // Runs after the input's marker, so the marker is not part of what is read after
        // `startSeq`.
        onSend: () => {
          startSeq = this.#deps.log.headSeq;
        },
      });
      return { ...sent, ...(await this.#record(startSeq, options, stop.signal)) };
    } finally {
      stop.dispose();
    }
  }

  /**
   * The hooks that wait for the speech to settle before the input: outside the input queue, and in
   * it again for speech that came while the request waited there ({@link settleEnds}). Without
   * `settleMs`, only the abort check in the queue.
   */
  #settleHooks(options: Options, signal: AbortSignal): InputHooks {
    const checkAborted = () => {
      if (signal.aborted) throw abortReason(signal);
    };
    const { settleMs } = options;
    if (settleMs === 0) return { beforeInject: checkAborted };
    const outsideEnd = settleEnds.outside(this.#now(), options.timeoutMs);
    return {
      beforeQueue: () => this.#settle(settleMs, outsideEnd, signal),
      beforeInject: async () => {
        const end = settleEnds.inQueue(outsideEnd, this.#now(), API_LIMITS.capture.settleHoldMs);
        await this.#settle(settleMs, end, signal);
        checkAborted();
      },
    };
  }

  /**
   * Waits for the speech to settle ({@link SettleWindow}), until `end` at the latest. Markers and
   * clears don't shorten the wait: it goes by when speech was received, not by what the buffer
   * holds.
   */
  async #settle(settleMs: number, end: number, signal: AbortSignal): Promise<void> {
    const window = new SettleWindow(
      this.#now(),
      { settleMs, end },
      this.#deps.log.lastSpeechTick ?? undefined,
    );
    if (window.settled) return;
    await this.#follow(
      null,
      signal,
      () => window.deadline(),
      (event) => {
        if (event.type !== 'entry' || event.entry.kind !== 'speech') return undefined;
        window.onSpeech(event.entry.receivedTick);
        return 'rearm';
      },
    );
  }

  /** Follows the speech after `startSeq` until its {@link CaptureWindow} has passed. */
  async #record(
    startSeq: number,
    options: Options,
    signal: AbortSignal,
  ): Promise<InputCaptureResult> {
    const window = new CaptureWindow(this.#now(), options, API_LIMITS.capture.entries);
    let truncated = false;
    // Speech received while the input was sent is in the log already: the replay hands it over,
    // and it counts as the first speech.
    await this.#follow(
      startSeq,
      signal,
      () => window.deadline(),
      (event) => {
        if (event.type === 'truncated') truncated = true;
        if (event.type !== 'entry' || event.entry.kind !== 'speech') return undefined;
        return window.onSpeech(event.entry) ? 'rearm' : 'done';
      },
    );
    const { status, entries, omitted } = window.result();
    return { status, startSeq, entries, omitted, truncated };
  }

  /**
   * Hands `onEvent` the log's events after `since` (`null`: only new ones) until `deadline()`
   * (ms, read again at each `rearm`) has passed and everything in the log has been handed over.
   * Rejects when `signal` aborts.
   */
  async #follow(
    since: number | null,
    signal: AbortSignal,
    deadline: () => number,
    onEvent: (event: WatchEvent) => UntilStep,
  ): Promise<void> {
    await followUntil(
      this.#deps,
      {
        since,
        sessionId: undefined,
        signal,
        timeLeft: () => deadline() - this.#now(),
        startTimer: 'at once',
      },
      onEvent,
    );
  }

  #now(): number {
    return this.#deps.clock.monotonic();
  }
}
