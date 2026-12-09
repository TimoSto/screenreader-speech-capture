import { TerminalPrompt } from '../adapters/out/terminal/terminal-prompt.js';
import type { OperatorPrompt } from '../application/ports/out/operator-prompt.js';

/**
 * The console prompt, or `undefined` when nobody can answer: stdin or stdout is not a terminal
 * (a service, CI, a test, output piped to a file). `cancel` ends a pending question.
 */
export function createOperatorPrompt(
  warn: (message: string) => void,
  flush: () => Promise<void>,
  cancel?: AbortSignal,
): OperatorPrompt | undefined {
  if (process.stdin.isTTY !== true || process.stdout.isTTY !== true) return undefined;
  return new TerminalPrompt({
    input: process.stdin,
    output: process.stdout,
    flush,
    warn,
    terminal: true,
    ...(cancel === undefined ? {} : { signal: cancel }),
  });
}
