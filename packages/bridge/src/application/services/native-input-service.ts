import { API_LIMITS } from '@screenreader-speech-capture/shared';
import type { ServiceName } from '../../domain/child-service.js';
import { AppError, invalidField } from '../../domain/errors.js';
import { type KeyChord, type KeyName, parseKeyChord } from '../../domain/key-chord.js';
import type { FocusTarget, ForegroundWindow } from '../../domain/native-input.js';
import type {
  ClickRequest,
  InputHooks,
  PressKeysRequest,
  SendNativeInput,
  SentInput,
} from '../ports/in/send-native-input.js';
import type { Clock } from '../ports/out/clock.js';
import type { InputInjector } from '../ports/out/input-injector.js';
import type { Logger } from '../ports/out/logger.js';
import type { ProcessSupervisor } from '../ports/out/process-supervisor.js';
import type { WindowSystem } from '../ports/out/window-system.js';
import { abortReason, shuttingDown } from '../shared/abort.js';
import { BROWSER_TARGETS } from '../shared/browser-targets.js';
import type { InputQueue } from '../shared/input-queue.js';
import type { Shutdown } from '../shared/lifecycle.js';

interface NativeInputServiceDeps {
  injector: InputInjector;
  /** Names the window the input goes to, and tells whose it is. */
  windows: Pick<WindowSystem, 'foregroundWindow' | 'processTree'>;
  /** The supervisors of the services whose browsers an input may require. */
  services: Readonly<Record<ServiceName, Pick<ProcessSupervisor, 'pid'>>>;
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
 *
 * Keys with an `expectedTarget` are checked before every chord and stop at the first one whose
 * window in front isn't of that browser (docs/usage/native-input.md#requiring-a-target-window).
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
    { keys, delayMs: delay = delayMs.default, expectedTarget }: PressKeysRequest,
    hooks: InputHooks = {},
  ): Promise<SentInput> {
    const chords = parseKeys(keys);
    if (!Number.isInteger(delay) || delay < 0 || delay > delayMs.max) {
      throw invalidField('delayMs', `must be an integer from 0 to ${delayMs.max}`);
    }
    if (expectedTarget !== undefined && !Object.hasOwn(BROWSER_TARGETS, expectedTarget)) {
      throw invalidField('expectedTarget', 'must be mcp or playwright');
    }
    this.checkSupported(chords);
    const text = `keys ${typeof keys === 'string' ? keys : keys.join(' ')}`;
    let sent = 0;
    return this.enqueue(
      async (signal) => {
        await hooks.beforeInject?.();
        // With a target, the window is the one the first chord was checked against.
        let before = expectedTarget === undefined ? await this.sentTo() : {};
        for (const [index, chord] of chords.entries()) {
          // Also for 0 ms: only a pause lets the bridge see that the client hung up.
          if (index > 0) await this.deps.clock.sleep(delay, signal);
          // Only between chords, so a chord is always completed.
          signal.throwIfAborted();
          if (expectedTarget !== undefined) {
            const progress = { sentChords: sent, totalChords: chords.length };
            const window = await this.requireTarget(expectedTarget, progress, text);
            if (index === 0) before = { window };
            // The check takes a moment too.
            signal.throwIfAborted();
          }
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

  /**
   * The window in front, if it belongs to the process tree of `target`'s service. Rejects with
   * `WRONG_WINDOW` otherwise, also where that can't be told.
   */
  private async requireTarget(
    target: FocusTarget,
    progress: { sentChords: number; totalChords: number },
    text: string,
  ): Promise<ForegroundWindow> {
    const { windows, services, logger } = this.deps;
    const { service, name } = BROWSER_TARGETS[target];
    const refuse = (reason: string, window?: ForegroundWindow | null): never => {
      const done = `${progress.sentChords} of ${progress.totalChords} chords sent`;
      logger.warn(`${text}: ${done}: ${reason}`);
      throw new AppError('WRONG_WINDOW', `${done}: ${reason}`, {
        expectedTarget: target,
        ...progress,
        ...(window === undefined ? {} : { window }),
      });
    };

    const root = services[service].pid();
    if (root === null) return refuse(`${name} is not running`);
    let window: ForegroundWindow | null | undefined;
    let tree: Set<number>;
    try {
      window = await windows.foregroundWindow();
      if (window === undefined) return refuse('the bridge cannot read windows here');
      if (window === null) return refuse('no window is in front', null);
      tree = await windows.processTree(root);
    } catch (error) {
      if (error instanceof AppError && error.code === 'WRONG_WINDOW') throw error;
      const reason = error instanceof Error ? error.message : String(error);
      return refuse(`the window in front could not be checked (${reason})`);
    }
    if (!tree.has(window.pid)) {
      return refuse(
        `the window in front ("${window.title}", pid ${window.pid}) does not belong to the ` +
          `browser of ${name}`,
        window,
      );
    }
    return window;
  }

  private checkSupported(chords: readonly KeyChord[]): void {
    for (const key of chords.flatMap((chord) => [...chord.modifiers, chord.key])) {
      const reason = this.deps.injector.unsupportedReason(key);
      if (reason !== undefined) throw new AppError('INPUT_DISABLED', reason);
    }
  }

  private async press({ modifiers, key }: KeyChord): Promise<void> {
    const { injector } = this.deps;
    const held: KeyName[] = [];
    try {
      for (const modifier of modifiers) {
        await injector.keyDown(modifier);
        held.push(modifier);
      }
      await injector.keyTap(key);
    } catch (error) {
      // The chord's own error is the one to report: `release` logs its failures.
      await this.release(held);
      throw error;
    }
    const failed = await this.release(held);
    if (failed !== undefined) throw failed;
  }

  /**
   * Releases the held keys, the last one first. Every one is tried even if another fails: a
   * modifier left down would change all later input on the desktop. Resolves with the first
   * failure, `undefined` if all were released.
   */
  private async release(held: readonly KeyName[]): Promise<Error | undefined> {
    let first: Error | undefined;
    for (const key of [...held].reverse()) {
      try {
        await this.deps.injector.keyUp(key);
      } catch (error) {
        const failure = error instanceof Error ? error : new Error(String(error));
        this.deps.logger.error(
          `${key} could not be released, it may still be held down (${failure.message})`,
        );
        first ??= failure;
      }
    }
    return first;
  }

  exclusive<T>(task: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
    return this.enqueue(task, signal);
  }

  /**
   * Stops the running input before its next chord and rejects it, the queued input and every later
   * one with `SERVICE_UNAVAILABLE`. `Shutdown`: `BridgeLifecycleService` calls it.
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
