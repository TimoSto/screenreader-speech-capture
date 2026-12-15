/** How {@link RunCommand} runs an install step. */
export interface RunOptions {
  cwd?: string;
  /**
   * Run through the shell, needed for `npm.cmd` on Windows. The command line is joined from
   * `command` and `args` unquoted, so they must not contain anything the shell interprets.
   */
  shell?: boolean;
  signal?: AbortSignal;
  /** Longest the program may run. It is killed with everything it started. Default 10 minutes. */
  timeoutMs?: number;
}

/**
 * Runs a program to its end, for an install step. Rejects if it fails. The process adapter provides
 * it, and the Playwright and MCP adapters use it.
 */
export type RunCommand = (
  command: string,
  args: readonly string[],
  options?: RunOptions,
) => Promise<void>;
