/** Driven port: asks the person at the bridge's console. */
export interface OperatorPrompt {
  /**
   * Asks for another TCP port for the socket voice, because `failedPort` can't be used. Asks until
   * the answer is a whole number and resolves with it (its range is not checked), or with
   * `undefined` if the person quits or cancels, or the start is cancelled.
   */
  askForPort(failedPort: number): Promise<number | undefined>;
}
