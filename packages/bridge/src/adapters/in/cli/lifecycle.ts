import { errorDetail } from '@screenreader-speech-capture/shared/rules';
import type { Logger } from '../../../application/ports/out/logger.js';

/** What the lifecycle needs from a running bridge. */
export interface StoppableBridge {
  readonly log: Logger;
  stop(reason?: string): Promise<void>;
}

/** The parts of `process` the lifecycle uses, so tests can pass a fake. */
export interface LifecycleProcess {
  readonly platform: NodeJS.Platform;
  on(event: string, listener: (value: unknown) => void): unknown;
  exit(code: number): void;
}

interface LifecycleOptions {
  /** How long a shutdown may take before the process exits anyway. Default 10 s. */
  timeoutMs?: number;
  /** Writes out buffered console output. Default: drains stdout and stderr. */
  flush?: () => Promise<void>;
  /**
   * Called right before the process exits without the bridge having stopped (watchdog, second
   * signal), and again on any exit of the process, synchronously: the child processes would be
   * left behind otherwise.
   */
  onForcedExit?: () => void;
  /** Reports a crash that happens before there is a bridge log. Default: a line on stderr. */
  report?: (message: string) => void;
}

const reportToStderr = (message: string): void => {
  process.stderr.write(`screenreader-speech-capture-bridge: ${message}\n`);
};

const SHUTDOWN_TIMEOUT_MS = 10_000;

/** Ctrl+C, `kill`, closing the console window, and Ctrl+Break on Windows. */
export function shutdownSignals(platform: NodeJS.Platform): NodeJS.Signals[] {
  const signals: NodeJS.Signals[] = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  if (platform === 'win32') signals.push('SIGBREAK');
  return signals;
}

/** Resolves once everything written to `stream` so far is handed to the OS. */
function drain(stream: NodeJS.WritableStream): Promise<void> {
  return new Promise((resolve) => stream.write('', () => resolve()));
}

/** Default `flush`: drains stdout and stderr. The log file is written synchronously. */
export async function flushConsole(): Promise<void> {
  await Promise.all([drain(process.stdout), drain(process.stderr)]);
}

/**
 * Starts the bridge with `start`, then stops it gracefully and exits the process
 * (docs/usage/operations.md#shutdown):
 *
 * - on a shutdown signal. A second signal exits at once.
 * - on an uncaught exception or unhandled rejection, which is logged with its stack. Exit code 1.
 *   While the bridge still starts, there is nothing to stop yet: it exits at once.
 * - if the shutdown takes longer than `timeoutMs`, it exits anyway with code 1.
 *
 * The exit code is 0 unless something failed. Console output is flushed before exiting.
 *
 * The signal and crash handlers are installed before `start`. A signal that arrives while the
 * bridge starts is not fatal: the bridge stops as soon as it has started. That signal also aborts
 * the `cancel` signal `start` gets, which ends a question on the console the start waits for.
 * `start` hands its log to `logTo` as soon as it has one, so a crash during the start gets there.
 * Resolves once started; rejects like `start`.
 */
export async function runUntilStopped(
  start: (cancel: AbortSignal, logTo: (log: Logger) => void) => Promise<StoppableBridge>,
  proc: LifecycleProcess,
  options: LifecycleOptions = {},
): Promise<void> {
  const {
    timeoutMs = SHUTDOWN_TIMEOUT_MS,
    flush = flushConsole,
    onForcedExit,
    report = reportToStderr,
  } = options;
  // Set once `start` resolves. The signal handlers below are installed before that.
  let bridge: StoppableBridge | undefined = undefined;
  let log: Logger | undefined = undefined;
  let earlySignal: string | undefined;
  let stopping = false;
  let exiting = false;
  let exitCode = 0;
  let watchdog: NodeJS.Timeout | undefined;
  const cancelStart = new AbortController();

  /** Ends the child processes the graceful stop didn't get to. */
  const killLeftovers = () => {
    try {
      onForcedExit?.();
    } catch {
      // Exiting matters more.
    }
  };
  const forceExit = (code: number) => {
    killLeftovers();
    proc.exit(code);
  };

  const exit = (code: number) => {
    // A second exit (watchdog, second signal) while flushing doesn't wait again.
    if (exiting) return forceExit(code);
    exiting = true;
    void flush()
      .catch(() => undefined)
      .then(() => {
        clearTimeout(watchdog);
        proc.exit(code);
      });
  };

  const shutdown = (running: StoppableBridge, reason: string) => {
    stopping = true;
    watchdog = setTimeout(() => {
      running.log.error(`shutdown did not finish within ${timeoutMs / 1000} s, exiting`);
      exiting = true;
      forceExit(1);
    }, timeoutMs).unref();
    running.stop(reason).then(
      () => exit(exitCode),
      // stop() has logged what failed.
      () => exit(1),
    );
  };

  // The backstop: an exit that came past `stop()`, for example while the bridge starts.
  proc.on('exit', killLeftovers);

  for (const signal of shutdownSignals(proc.platform)) {
    proc.on(signal, () => {
      if (bridge === undefined) {
        // Still starting: stop once started, or give up at the second signal.
        if (earlySignal === undefined) {
          earlySignal = signal;
          cancelStart.abort();
        } else {
          killLeftovers();
          exit(1);
        }
        return;
      }
      if (!stopping) return shutdown(bridge, signal);
      bridge.log.warn(`${signal} again, exiting without waiting`);
      killLeftovers();
      exit(1);
    });
  }

  const crash = (what: string) => (error: unknown) => {
    const message = `${what}: ${errorDetail(error)}`;
    const target = bridge?.log ?? log;
    if (target === undefined) report(message);
    else target.error(message);
    exitCode = 1;
    if (bridge === undefined) {
      // Still starting: there is nothing to stop, and the start may never finish.
      killLeftovers();
      exit(1);
    } else if (!stopping) shutdown(bridge, 'crash');
  };
  proc.on('uncaughtException', crash('uncaught exception'));
  proc.on('unhandledRejection', crash('unhandled rejection'));

  const started = await start(cancelStart.signal, (startLog) => (log = startLog));
  // A crash or a second signal during the start: the process is on its way out.
  if (exiting) return;
  bridge = started;

  if (earlySignal !== undefined) shutdown(bridge, earlySignal);
}
