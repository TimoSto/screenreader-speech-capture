import { API_LIMITS } from '@screenreader-speech-capture/shared';
import { AppError, invalidField } from '../../domain/errors.js';
import { type KeyChord, parseKeyChord } from '../../domain/key-chord.js';
import type { Shutdown } from '../ports/in/lifecycle.js';
import type {
  ClickRequest,
  InputHooks,
  InputQueue,
  PressKeysRequest,
  SendNativeInput,
  SentInput,
} from '../ports/in/send-native-input.js';
import type { Clock } from '../ports/out/clock.js';
import type { InputInjector } from '../ports/out/input-injector.js';
import type { Logger } from '../ports/out/logger.js';
import type { WindowSystem } from '../ports/out/window-system.js';
import { abortReason, shuttingDown } from '../shared/abort.js';

interface NativeInputServiceDeps {
  injector: InputInjector;
  /** Names the window the input goes to. */
  windows: Pick<WindowSystem, 'foregroundWindow'>;
  clock: Pick<Clock, 'sleep'>;
  logger: Logger;
}

const { coordinate, delayMs, maxKeys } = API_LIMITS.input;
const BUTTONS = ['left', 'right', 'middle'];

function checkCoordinate(field: string, value: number): void {
  if (!Number.isInteger(value) || Math.abs(value) > coordinate) {
    throw invalidField(field, `must be an integer from -${coordinate} to ${coordinate}`);
  }
}

/** Parses the request's keys: one chord or a non-empty sequence of at most `maxKeys`. */
function parseKeys(keys: string | readonly string[]): KeyChord[] {
  const list = typeof keys === 'string' ? [keys] : keys;
  if (list.length === 0 || list.length > maxKeys) {
    throw invalidField('keys', `must hold 1 to ${maxKeys} chords`);
  }
  return list.map(parseKeyChord);
}

/**
 * Clicks and key presses on the machine (docs/usage/native-input.md). A request is checked before
 * anything is sent. All requests share one queue, so a click and a chord (or two sequences) never
 * interleave. Modifiers of a chord are released again even when a key fails.
 *
 * Input nobody waits for isn't sent (docs/usage/native-input.md#when-the-client-gives-up): a
 * request whose signal aborts, or any request once the bridge shuts down, is dropped while it is
 * queued and stops between two chords.
 */
export class NativeInputService implements SendNativeInput, InputQueue, Shutdown {
  private queue: Promise<unknown> = Promise.resolve();
  /** One per queued or running request. */
  private readonly pending = new Set<AbortController>();
  private closed = false;

  constructor(private readonly deps: NativeInputServiceDeps) {}

  async click({ x, y, button = 'left' }: ClickRequest, hooks: InputHooks = {}): Promise<SentInput> {
    checkCoordinate('x', x);
    checkCoordinate('y', y);
    if (!BUTTONS.includes(button)) {
      throw invalidField('button', 'must be left, right or middle');
    }
    let sent = false;
    return this.enqueue(
      async (signal) => {
        await hooks.beforeInject?.();
        const before = await this.sentTo();
        signal.throwIfAborted();
        await this.deps.injector.click(x, y, button);
        sent = true;
        this.deps.logger.info(`click ${button} at ${x},${y}`);
        return before;
      },
      hooks.signal,
      () => (sent ? undefined : 'click not sent'),
    );
  }

  async pressKeys(
    { keys, delayMs: delay = delayMs.default }: PressKeysRequest,
    hooks: InputHooks = {},
  ): Promise<SentInput> {
    const chords = parseKeys(keys);
    if (!Number.isInteger(delay) || delay < 0 || delay > delayMs.max) {
      throw invalidField('delayMs', `must be an integer from 0 to ${delayMs.max}`);
    }
    this.checkSupported(chords);
    const text = `keys ${typeof keys === 'string' ? keys : keys.join(' ')}`;
    let sent = 0;
    return this.enqueue(
      async (signal) => {
        await hooks.beforeInject?.();
        const before = await this.sentTo();
        for (const [index, chord] of chords.entries()) {
          // Also for 0 ms: only a pause lets the bridge see that the client hung up.
          if (index > 0) await this.deps.clock.sleep(delay, signal);
          // Only between chords, so a chord is always completed.
          signal.throwIfAborted();
          await this.press(chord);
          sent++;
        }
        this.deps.logger.info(text);
        return before;
      },
      hooks.signal,
      () =>
        sent === chords.length ? undefined : `${text}: ${sent} of ${chords.length} chords sent`,
    );
  }

  /**
   * The window in front, read in the input queue right before the input. Only extra information:
   * if it can't be read, the input is sent all the same.
   */
  private async sentTo(): Promise<SentInput> {
    try {
      const window = await this.deps.windows.foregroundWindow();
      return window === undefined ? {} : { window };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.deps.logger.warn(`input: the foreground window could not be read (${reason})`);
      return {};
    }
  }

  private checkSupported(chords: readonly KeyChord[]): void {
    for (const key of chords.flatMap((chord) => [...chord.modifiers, chord.key])) {
      const reason = this.deps.injector.unsupportedReason(key);
      if (reason !== undefined) throw new AppError('INPUT_DISABLED', reason);
    }
  }

  private async press({ modifiers, key }: KeyChord): Promise<void> {
    const { injector } = this.deps;
    const held: string[] = [];
    try {
      for (const modifier of modifiers) {
        await injector.keyDown(modifier);
        held.push(modifier);
      }
      await injector.keyTap(key);
    } finally {
      for (const modifier of held.reverse()) await injector.keyUp(modifier);
    }
  }

  exclusive<T>(task: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
    return this.enqueue(task, signal);
  }

  /**
   * Stops the running input before its next chord and rejects it, the queued input and every later
   * one with `SERVICE_UNAVAILABLE`. The `Shutdown` lifecycle port: only the composition root calls
   * it.
   */
  shutdown(): void {
    this.closed = true;
    for (const stop of [...this.pending]) stop.abort(shuttingDown());
  }

  /**
   * Runs `task` after the earlier ones; a failed task doesn't stop the later ones. `task` isn't
   * run if `signal` aborted or the bridge shut down by its turn. `unsent` says what a stopped
   * request leaves unsent, for the log.
   */
  private async enqueue<T>(
    task: (signal: AbortSignal) => Promise<T>,
    signal?: AbortSignal,
    unsent: () => string | undefined = () => undefined,
  ): Promise<T> {
    const stop = new AbortController();
    const onAbort = () => stop.abort(abortReason(signal!));
    if (this.closed) stop.abort(shuttingDown());
    else if (signal?.aborted) onAbort();
    else signal?.addEventListener('abort', onAbort, { once: true });
    this.pending.add(stop);
    const run = this.queue.then(() => {
      stop.signal.throwIfAborted();
      return task(stop.signal);
    });
    this.queue = run.catch(() => undefined);
    try {
      return await run;
    } catch (error) {
      const what = stop.signal.aborted ? unsent() : undefined;
      if (what !== undefined) {
        this.deps.logger.warn(`${what} (${abortReason(stop.signal).message})`);
      }
      throw error;
    } finally {
      signal?.removeEventListener('abort', onAbort);
      this.pending.delete(stop);
    }
  }
}
