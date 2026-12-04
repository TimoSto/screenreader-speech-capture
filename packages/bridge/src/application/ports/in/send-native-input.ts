import type { FocusTarget, ForegroundWindow, MouseButton } from '../../../domain/native-input.js';

export interface ClickRequest {
  /** Screen position in physical pixels. */
  x: number;
  y: number;
  /** Default `left`. */
  button?: MouseButton | undefined;
  /**
   * Put a marker into the speech log (docs/usage/native-input.md#markers-in-the-speech-log).
   * Default `true`.
   */
  mark?: boolean | undefined;
  /**
   * Nobody waits for the input any more, for example because the HTTP client disconnected: input
   * that is queued isn't sent, and a sequence stops before its next chord.
   */
  signal?: AbortSignal | undefined;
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
  /** As for a click: one marker for the whole request. Default `true`. */
  mark?: boolean | undefined;
  /** As for a click. */
  signal?: AbortSignal | undefined;
}

/** What is known about input that was sent. */
export interface SentInput {
  /**
   * The window that was in front right before the input, `null` if none was; missing where the
   * bridge can't tell (docs/usage/native-input.md#which-window-received-the-input).
   */
  window?: ForegroundWindow | null;
}

/** What a caller runs at fixed points of a request. */
export interface InputHooks {
  /**
   * Runs in the input queue right before the input is sent, after the request was checked: no
   * other input runs between it and the input. If it rejects, nothing is sent.
   */
  beforeInject?: (() => Promise<void> | void) | undefined;
  /**
   * Runs once, right before the first input goes out: after the last check and after the
   * request's marker, with nothing in between that lets other work run.
   */
  onSend?: (() => void) | undefined;
}

/**
 * Native mouse and keyboard input on the machine the bridge runs on
 * (docs/usage/native-input.md). Requests run one after the other. A request that is stopped (its
 * `signal`, or the bridge shutting down: `SERVICE_UNAVAILABLE`) rejects with the
 * reason; part of a sequence may have been sent by then. So may it when a request with an
 * `expectedTarget` rejects with `WRONG_WINDOW`.
 */
export interface SendNativeInput {
  click(request: ClickRequest, hooks?: InputHooks): Promise<SentInput>;
  pressKeys(request: PressKeysRequest, hooks?: InputHooks): Promise<SentInput>;
}
