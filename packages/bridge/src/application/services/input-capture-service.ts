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
  /** Only because `followUntil` asks for it: it takes turns in a replay, and a capture has none. */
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

const isSpeech = (event: WatchEvent): event is Extract<WatchEvent, { type: 'entry' }> =>
  event.type === 'entry' && event.entry.kind === 'speech';

/**
 * Native input that records the speech it causes
 * (docs/usage/native-input.md#capturing-the-speech-an-input-causes). The start `seq` is read in the
 * input queue right before the input is sent, after the input's marker, so no speech that arrived
 * before the input gets into the capture. Input requested later is not held back, and its speech
 * does. The speech is collected as it arrives, from before the input on: a clear or a full buffer
 * takes nothing out of a capture. Silence is timed from the entries' `receivedTick` (the bridge's
 * monotonic clock), not from when a client got them.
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
    const window = new CaptureWindow(options, API_LIMITS.capture.entries);
    let startSeq = 0;
    let stopCollecting = () => {};
    const stop = linkSignals(this.#deps.shutdown, signal);
    try {
      const sent = await send(stop.signal, {
        ...this.#settleHooks(options, stop.signal),
        // Runs after the input's marker, so the marker isn't after `startSeq`.
        onSend: () => {
          startSeq = this.#deps.log.headSeq;
          stopCollecting = this.#deps.events.subscribe((event) => {
            if (isSpeech(event)) window.onSpeech(event.entry);
          });
        },
      });
      // No `await` up to where `#record` follows the log: speech in between would be lost.
      stopCollecting();
      await this.#record(window, stop.signal);
      return { ...sent, startSeq, ...window.result(), truncated: false };
    } finally {
      stopCollecting();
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
      signal,
      () => window.deadline(),
      (event) => {
        if (!isSpeech(event)) return undefined;
        window.onSpeech(event.entry.receivedTick);
        return 'rearm';
      },
    );
  }

  /** The input was sent: adds the speech that follows, until the {@link CaptureWindow} has passed. */
  async #record(window: CaptureWindow, signal: AbortSignal): Promise<void> {
    window.sent(this.#now());
    await this.#follow(
      signal,
      () => window.deadline(),
      (event) => {
        if (!isSpeech(event)) return undefined;
        return window.onSpeech(event.entry) ? 'rearm' : 'done';
      },
    );
  }

  /**
   * Hands `onEvent` the log's new events until `deadline()` (ms, read again at each `rearm`) has
   * passed. Rejects when `signal` aborts.
   */
  async #follow(
    signal: AbortSignal,
    deadline: () => number,
    onEvent: (event: WatchEvent) => UntilStep,
  ): Promise<void> {
    await followUntil(
      this.#deps,
      {
        since: null,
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
