/**
 * The queue every native input request runs in, so other work can't interleave with input.
 * `NativeInputService` owns it; `WindowFocusService` runs its focus in it.
 */
export interface InputQueue {
  /**
   * Runs `task` after the input already queued; nothing queued later starts before it ends. If
   * `signal` aborts or the bridge shuts down first, `task` never runs and the call rejects with
   * that reason. A running task learns about it from the signal it is given.
   */
  exclusive<T>(task: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T>;
}
