import { createInterface } from 'node:readline/promises';
import type { OperatorPrompt } from '../../../application/ports/out/operator-prompt.js';

interface TerminalPromptOptions {
  input: NodeJS.ReadableStream;
  output: NodeJS.WritableStream;
  /**
   * Writes out the log lines still buffered for the console, so they come before the question
   * (`flushTerminal`: the log goes through a worker on the terminal).
   */
  flush: () => Promise<void>;
  /** Whether `input` and `output` are a terminal: Ctrl+C then cancels. Default: `output.isTTY`. */
  terminal?: boolean;
  /** Aborted when the start is cancelled, for example by a shutdown signal: `ask` cancels too. */
  signal?: AbortSignal;
}

/**
 * Driven adapter: asks a question on the console and reads one line. Ctrl+C, end of input (Ctrl+D,
 * Ctrl+Z on Windows) and the `signal` cancel it. It lets go of the input after each question, so
 * the process can still exit.
 */
export class TerminalPrompt implements OperatorPrompt {
  constructor(private readonly options: TerminalPromptOptions) {}

  async ask(question: string): Promise<string | undefined> {
    const { input, output, flush, terminal, signal } = this.options;
    if (signal?.aborted === true) return undefined;
    await flush().catch(() => undefined);

    const rl = createInterface({ input, output, ...(terminal === undefined ? {} : { terminal }) });
    const abortQuestion = new AbortController();
    let settled = false;
    let cancel: () => void = () => undefined;
    const cancelled = new Promise<undefined>((resolve) => {
      cancel = () => {
        if (settled) return;
        settled = true;
        // The next log line starts on its own line, not after the question.
        output.write('\n');
        resolve(undefined);
      };
    });
    rl.once('SIGINT', cancel);
    rl.once('close', cancel);
    signal?.addEventListener('abort', cancel, { once: true });
    try {
      const answer = rl.question(question, { signal: abortQuestion.signal }).then(
        (line) => line.trim(),
        () => undefined,
      );
      const result = await Promise.race([answer, cancelled]);
      settled = true;
      return result;
    } finally {
      signal?.removeEventListener('abort', cancel);
      abortQuestion.abort();
      rl.close();
    }
  }
}
