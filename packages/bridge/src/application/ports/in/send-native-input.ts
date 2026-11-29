import type { ForegroundWindow } from '../out/window-system.js';
import type { FocusTarget } from './focus-window.js';

export type MouseButton = 'left' | 'right' | 'middle';

export interface ClickRequest {
  /** Screen position in physical pixels. */
  x: number;
  y: number;
  /** Default `left`. */
  button?: MouseButton | undefined;
}

export interface PressKeysRequest {
  /** One chord (`Insert+T`) or a sequence of chords. */
  keys: string | readonly string[];
  /** Pause between the chords of a sequence in milliseconds. */
  delayMs?: number | undefined;
  /**
   * Only send a chord while a window of this browser is in front
   * (docs/usage/native-input.md#requiring-a-target-window).
   */
  expectedTarget?: FocusTarget | undefined;
}

/** What is known about input that was sent. */
export interface SentInput {
  /**
   * The window that was in front right before the input, `null` if none was; missing where the
   * bridge can't tell (docs/usage/native-input.md#which-window-received-the-input).
   */
  window?: ForegroundWindow | null;
}

/** The queue every native input request runs in, so other work can't interleave with input. */
export interface InputQueue {
  /**
   * Runs `task` after the input already queued; nothing queued later starts before it ends. If
   * `signal` aborts or the bridge shuts down first, `task` never runs and the call rejects with
   * that reason. A running task learns about it from the signal it is given.
   */
  exclusive<T>(task: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T>;
}

export interface InputHooks {
  /**
   * Nobody waits for the input any more, for example because the HTTP client disconnected: input
   * that is queued isn't sent, and a sequence stops before its next chord.
   */
  signal?: AbortSignal | undefined;
  /**
   * Runs in the input queue right before the input is sent, after the request was checked: no
   * other input runs between it and the input. If it rejects, nothing is sent.
   */
  beforeInject?: (() => Promise<void> | void) | undefined;
}

/**
 * Native mouse and keyboard input on the machine the bridge runs on
 * (docs/usage/native-input.md). Requests run one after the other. A request that is stopped (see
 * `InputHooks.signal`, or the bridge shutting down: `SERVICE_UNAVAILABLE`) rejects with the
 * reason; part of a sequence may have been sent by then. So may it when a request with an
 * `expectedTarget` rejects with `WRONG_WINDOW`.
 */
export interface SendNativeInput {
  click(request: ClickRequest, hooks?: InputHooks): Promise<SentInput>;
  pressKeys(request: PressKeysRequest, hooks?: InputHooks): Promise<SentInput>;
}
