import { API_LIMITS, errorMessage, toError } from '@screenreader-speech-capture/shared/rules';
import { AppError } from '../../domain/errors.js';
import { type KeyChord, type KeyName, isModifierKey } from '../../domain/key-chord.js';
import {
  type FocusTarget,
  type ForegroundWindow,
  type TargetFacts,
  WrongWindowError,
  clickInput,
  checkTarget,
  keySequence,
  parseTarget,
} from '../../domain/native-input.js';
import type {
  ClickRequest,
  PressKeysRequest,
  SendNativeInput,
  SentInput,
} from '../ports/in/send-native-input.js';
import type { Clock } from '../ports/out/clock.js';
import type { InputInjector } from '../ports/out/input-injector.js';
import type { Logger } from '../ports/out/logger.js';
import type { HookedNativeInput, InputHooks } from '../contracts/hooked-native-input.js';
import type { ServiceProcess } from '../contracts/service-process.js';
import type { ProcessTree } from '../ports/out/process-tree.js';
import type { WindowSystem } from '../ports/out/window-system.js';
import { intOption } from '../support/int-option.js';
import { abortReason } from '../support/abort.js';
import { addInputMarker } from '../support/input-marker.js';
import type { InputQueue } from '../support/input-queue.js';
import { requireAvailable } from '../support/require-available.js';
import type { SpeechLog } from '../../domain/speech-log.js';

interface NativeInputServiceDeps {
  injector: InputInjector;
  /** Names the window the input goes to, and tells whose it is. */
  windows: Pick<WindowSystem, 'foregroundWindow'>;
  /** Tells whose a window is. */
  processTree: ProcessTree;
  /** The processes of the services whose browsers an input may require. */
  processes: ServiceProcess;
  clock: Pick<Clock, 'now' | 'sleep'>;
  /** Gets a marker for every request that sends input. */
  log: Pick<SpeechLog, 'addMarker'>;
  logger: Logger;
  /** The input queue, shared with the window focus. */
  queue: InputQueue;
}

const { delayMs } = API_LIMITS.input;

/**
 * How long a chord's modifiers stay down after its key. In browse mode NVDA catches `Tab` and sends
 * it on to the browser a moment later, on a busy machine after more than 150 ms. If the `Shift` of
 * `Shift+Tab` is released before that, the browser mostly gets a plain `Tab` (#689, #1014;
 * docs/implementation/decisions.md#modifiers-are-held-for-250-ms).
 */
export const MODIFIER_HOLD_MS = 250;

/**
 * How long after a chord's modifiers are released, or one pressed on its own, they are released once
 * more. While NVDA sends a key on to the browser it ignores injected keys, for about 20 ms: a release
 * in that time is lost on it, and it takes every later key as if the modifier were held (#1014).
 * Longer than that time, so that it hardly ever swallows both
 * (docs/implementation/decisions.md#modifiers-are-released-twice).
 */
export const MODIFIER_RERELEASE_MS = 50;

/**
 * Clicks and key presses on the machine (docs/usage/native-input.md). A request is checked before
 * anything is sent. All requests share one queue, so a click and a chord (or two sequences) never
 * interleave. Modifiers of a chord are released again even when a key fails.
 *
 * Input nobody waits for isn't sent (docs/usage/native-input.md#when-the-client-gives-up): a
 * request whose signal aborts, or any request once the bridge shuts down, is dropped while it is
 * queued and stops between two chords.
 *
 * Keys with an `expectedTarget` are checked before every chord and stop at the first one whose
 * window in front isn't of that browser (docs/usage/native-input.md#requiring-a-target-window).
 *
 * A request that gets to send its input puts one marker into the speech log first, unless it says
 * `mark: false` (docs/usage/native-input.md#markers-in-the-speech-log).
 */
export class NativeInputService implements SendNativeInput, HookedNativeInput {
  readonly #deps: NativeInputServiceDeps;

  constructor(deps: NativeInputServiceDeps) {
    this.#deps = deps;
  }

  async click(
    { x, y, button = 'left', mark = true, signal: caller }: ClickRequest,
    hooks: InputHooks = {},
  ): Promise<SentInput> {
    const input = clickInput(x, y, button);
    this.#checkAvailable();
    let sent = false;
    const unsent = () => (sent ? undefined : 'click not sent');
    // Only awaited when there is one: an `await` alone would let later requests join the queue first.
    if (hooks.beforeQueue !== undefined) await this.#beforeQueue(hooks.beforeQueue, caller, unsent);
    return this.#deps.queue.exclusive(
      async (signal) => {
        await hooks.beforeInject?.();
        const before = await this.#sentTo();
        signal.throwIfAborted();
        this.#announce(mark ? input.label : undefined, hooks);
        await this.#deps.injector.click(input.x, input.y, input.button);
        sent = true;
        this.#deps.logger.info(`click ${input.button} at ${input.x},${input.y}`);
        return before;
      },
      caller,
      unsent,
    );
  }

  async pressKeys(
    { keys, delayMs: requested, expectedTarget, mark = true, signal: caller }: PressKeysRequest,
    hooks: InputHooks = {},
  ): Promise<SentInput> {
    const { chords, label, text } = keySequence(keys);
    const delay = intOption('delayMs', requested, {
      fallback: delayMs.default,
      min: 0,
      max: delayMs.max,
    });
    if (expectedTarget !== undefined) parseTarget('expectedTarget', expectedTarget);
    this.#checkAvailable();
    this.#checkSupported(chords);
    let sent = 0;
    const unsent = () =>
      sent === chords.length ? undefined : `${text}: ${sent} of ${chords.length} chords sent`;
    // Only awaited when there is one: an `await` alone would let later requests join the queue first.
    if (hooks.beforeQueue !== undefined) await this.#beforeQueue(hooks.beforeQueue, caller, unsent);
    return this.#deps.queue.exclusive(
      async (signal) => {
        await hooks.beforeInject?.();
        // With a target, the window is the one the first chord was checked against.
        let before = expectedTarget === undefined ? await this.#sentTo() : {};
        for (const [index, chord] of chords.entries()) {
          // Also for 0 ms: only a pause lets the bridge see that the client hung up.
          if (index > 0) await this.#deps.clock.sleep(delay, signal);
          // Only between chords, so a chord is always completed.
          signal.throwIfAborted();
          if (expectedTarget !== undefined) {
            const progress = { sentChords: sent, totalChords: chords.length };
            const window = await this.#requireTarget(expectedTarget, progress, text);
            if (index === 0) before = { window };
            // The check takes a moment too.
            signal.throwIfAborted();
          }
          if (index === 0) this.#announce(mark ? label : undefined, hooks);
          await this.#press(chord);
          sent++;
        }
        this.#deps.logger.debug(text);
        return before;
      },
      caller,
      unsent,
    );
  }

  /**
   * Runs the request's `beforeQueue` hook. A request whose `caller` aborted meanwhile is logged
   * like one dropped in the queue (docs/usage/native-input.md#when-the-client-gives-up).
   */
  async #beforeQueue(
    beforeQueue: () => Promise<void> | void,
    caller: AbortSignal | undefined,
    unsent: () => string | undefined,
  ): Promise<void> {
    if (beforeQueue === undefined) return;
    try {
      await beforeQueue();
    } catch (error) {
      const what = unsent();
      if (caller?.aborted === true && what !== undefined) {
        this.#deps.logger.warn(`${what} (${abortReason(caller).message})`);
      }
      throw error;
    }
  }

  /**
   * Called right before a request's first input: adds its marker (none without a `label`), then
   * calls `onSend`.
   */
  #announce(label: string | undefined, { onSend }: InputHooks): void {
    const { log, clock } = this.#deps;
    if (label !== undefined) addInputMarker(log, clock, label);
    onSend?.();
  }

  /**
   * The window in front, read in the input queue right before the input. Only extra information:
   * if it can't be read, the input is sent all the same.
   */
  async #sentTo(): Promise<SentInput> {
    try {
      const window = await this.#deps.windows.foregroundWindow();
      return window === undefined ? {} : { window };
    } catch (error) {
      const reason = errorMessage(error);
      this.#deps.logger.warn(`input: the foreground window could not be read (${reason})`);
      return {};
    }
  }

  /**
   * The window in front, if it belongs to the process tree of `target`'s service. Rejects with
   * `wrong-window` otherwise, also where that can't be told.
   */
  async #requireTarget(
    target: FocusTarget,
    progress: { sentChords: number; totalChords: number },
    text: string,
  ): Promise<ForegroundWindow> {
    const { processes, logger } = this.#deps;
    const verdict = checkTarget(target, await this.#factsOf(processes.pid()));
    if (verdict.ok) return verdict.window;
    const done = `${progress.sentChords} of ${progress.totalChords} chords sent`;
    logger.warn(`${text}: ${done}: ${verdict.reason}`);
    throw new WrongWindowError(`${done}: ${verdict.reason}`, {
      expectedTarget: target,
      ...progress,
      window: verdict.window,
    });
  }

  /** Reads the window in front and the target's process tree, as far as they can be read. */
  async #factsOf(root: number | null): Promise<TargetFacts> {
    if (root === null) return { state: 'not-running' };
    const { windows, processTree } = this.#deps;
    try {
      const window = await windows.foregroundWindow();
      if (window === undefined) return { state: 'no-window-system' };
      if (window === null) return { state: 'none-in-front' };
      return { state: 'in-front', window, tree: await processTree.treeOf(root) };
    } catch (error) {
      return { state: 'unreadable', reason: errorMessage(error) };
    }
  }

  /** Before the queue: a request that can't send anything doesn't wait for other input or speech. */
  #checkAvailable(): void {
    requireAvailable(this.#deps.injector.availability, 'Native input is not available');
  }

  #checkSupported(chords: readonly KeyChord[]): void {
    for (const key of chords.flatMap((chord) => [...chord.modifiers, chord.key])) {
      const reason = this.#deps.injector.unsupportedReason(key);
      if (reason !== undefined) throw new AppError('input-disabled', reason);
    }
  }

  async #press({ modifiers, key }: KeyChord): Promise<void> {
    const { injector } = this.#deps;
    const held: KeyName[] = [];
    try {
      for (const modifier of modifiers) {
        await injector.keyDown(modifier);
        held.push(modifier);
      }
      await injector.keyTap(key);
      // No signal: the chord is completed, its modifiers released, even when the client hangs up.
      if (held.length > 0) await this.#deps.clock.sleep(MODIFIER_HOLD_MS);
    } catch (error) {
      // The chord's own error is the one to report: `release` logs its failures.
      await this.#release(held, key);
      throw error;
    }
    const failed = await this.#release(held, key);
    if (failed !== undefined) throw failed;
  }

  /**
   * Releases the held keys, and once more after {@link MODIFIER_RERELEASE_MS}. The chord's own key,
   * which its tap released, joins the second release if it is a modifier (`Shift` on its own).
   * Resolves with the first failure of the first release, `undefined` if all were released. The
   * second is only a safeguard: its failures are logged and don't fail a chord that was sent.
   */
  async #release(held: readonly KeyName[], key: KeyName): Promise<Error | undefined> {
    const again = isModifierKey(key) ? [...held, key] : held;
    if (again.length === 0) return undefined;
    const { clock, logger } = this.#deps;
    const failed = await this.#keysUp(held, (key, { message }) =>
      logger.error(`${key} could not be released, it may still be held down (${message})`),
    );
    // No signal, as for the hold. In the queue, so it can't release a later chord's modifier.
    await clock.sleep(MODIFIER_RERELEASE_MS);
    await this.#keysUp(again, (key, { message }) =>
      logger.warn(`${key} could not be released a second time (${message})`),
    );
    return failed;
  }

  /**
   * Sends a key-up for each key, the last one first. Every one is tried even if another fails: a
   * modifier left down would change all later input on the desktop. Resolves with the first failure.
   */
  async #keysUp(
    keys: readonly KeyName[],
    onFailure: (key: KeyName, failure: Error) => void,
  ): Promise<Error | undefined> {
    let first: Error | undefined;
    for (const key of [...keys].reverse()) {
      try {
        await this.#deps.injector.keyUp(key);
      } catch (error) {
        const failure = toError(error);
        onFailure(key, failure);
        first ??= failure;
      }
    }
    return first;
  }
}
