import type { ClickRequest, PressKeysRequest, SentInput } from '../ports/in/send-native-input.js';

/** Callbacks run at fixed points of an input request. */
export interface InputHooks {
  /**
   * Runs after the request was checked, before it joins the input queue: other input may run
   * meanwhile, so this is the place for a long wait. If it rejects, nothing is sent.
   */
  beforeQueue?: (() => Promise<void> | void) | undefined;
  /**
   * Runs in the input queue right before the input is sent, after the request was checked: no
   * other input runs between it and the input, so it holds everyone's input. If it rejects,
   * nothing is sent.
   */
  beforeInject?: (() => Promise<void> | void) | undefined;
  /**
   * Runs once, right before the first input goes out: after the last check and after the
   * request's marker, with nothing in between that lets other work run.
   */
  onSend?: (() => void) | undefined;
}

/**
 * Native input with hooks that run in the input queue: what `InputCaptureService` uses to start a
 * capture exactly at the input (docs/implementation/flows/input.md#a-key-press-with-capture).
 * Implemented by `NativeInputService`. The `SendNativeInput` in-port has no hooks, so no adapter
 * can run code in the queue.
 */
export interface HookedNativeInput {
  click(request: ClickRequest, hooks: InputHooks): Promise<SentInput>;
  pressKeys(request: PressKeysRequest, hooks: InputHooks): Promise<SentInput>;
}
