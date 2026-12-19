import { createInterface } from 'node:readline/promises';
import type { OperatorPrompt } from '../../../application/ports/out/operator-prompt.js';

interface TerminalPromptOptions {
  input: NodeJS.ReadableStream;
  output: NodeJS.WritableStream;
  /**
   * Writes out the log lines still buffered for the console, so they come before the question
   * (`Terminal.flush`: the log goes through a worker on the terminal).
   */
  flush: () => Promise<void>;
  /** Says what is wrong with an answer, before asking again (the `[config]` log). */
  warn: (message: string) => void;
  /** Whether `input` and `output` are a terminal: Ctrl+C then cancels. Default: `output.isTTY`. */
  terminal?: boolean;
  /** Aborted when the start is cancelled, for example by a shutdown signal: `ask` cancels too. */
  signal?: AbortSignal;
}

/** The streams of the console the process runs on. */
interface ConsoleStreams {
  input: NodeJS.ReadableStream & { isTTY?: boolean };
  output: NodeJS.WritableStream & { isTTY?: boolean };
}

/**
 * The prompt on the console, or `undefined` when nobody can answer: stdin or stdout is not a
 * terminal (a service, CI, a test, output piped to a file).
 */
export function createTerminalPrompt(
  options: Pick<TerminalPromptOptions, 'flush' | 'warn' | 'signal'>,
  streams: ConsoleStreams = { input: process.stdin, output: process.stdout },
): TerminalPrompt | undefined {
  const { input, output } = streams;
  if (input.isTTY !== true || output.isTTY !== true) return undefined;
  return new TerminalPrompt({ ...options, input, output, terminal: true });
}

/** Answers that quit instead of naming a port. */
const QUIT = new Set(['', 'q', 'quit', 'exit']);

/**
 * Driven adapter: asks a question on the console and reads one line. Ctrl+C, end of input (Ctrl+D,
 * Ctrl+Z on Windows) and the `signal` cancel it. It lets go of the input after each question, so
 * the process can still exit.
 */
export class TerminalPrompt implements OperatorPrompt {
  readonly #options: TerminalPromptOptions;

  constructor(options: TerminalPromptOptions) {
    this.#options = options;
  }

  async askForPort(failedPort: number): Promise<number | undefined> {
    for (;;) {
      const answer = await this.ask(
        `TCP port ${failedPort} can't be used. TCP port for the socket voice (Enter to quit): `,
      );
      if (answer === undefined || QUIT.has(answer.toLowerCase())) return undefined;
      if (/^\d+$/.test(answer)) return Number(answer);
      this.#options.warn(`${JSON.stringify(answer)} is not a port number`);
    }
  }

  /**
   * Shows `question` and resolves with the trimmed answer, or with `undefined` if the person
   * cancels (Ctrl+C, end of input) or the start is cancelled.
   */
  async ask(question: string): Promise<string | undefined> {
    const { input, output, flush, terminal, signal } = this.#options;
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
