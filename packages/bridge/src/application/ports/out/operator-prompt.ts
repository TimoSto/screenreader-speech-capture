/** Driven port: asks the person at the bridge's console. */
export interface OperatorPrompt {
  /**
   * Shows `question` and resolves with the trimmed answer, or with `undefined` if the person
   * cancels (Ctrl+C, end of input) or the start is cancelled.
   */
  ask(question: string): Promise<string | undefined>;
}
