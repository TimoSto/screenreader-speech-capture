/** The queue every native input request runs in, so other work can't interleave with input. */
export interface InputQueue {
  /**
   * Runs `task` after the input already queued; nothing queued later starts before it ends. If
   * `signal` aborts or the bridge shuts down first, `task` never runs and the call rejects with
   * that reason. A running task learns about it from the signal it is given. For the log, `unsent`
   * describes what a request stopped this way did not send (`undefined`: nothing).
   */
  exclusive<T>(
    task: (signal: AbortSignal) => Promise<T>,
    signal?: AbortSignal,
    unsent?: () => string | undefined,
  ): Promise<T>;
}
