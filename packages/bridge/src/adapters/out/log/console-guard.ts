/** Whether a stream of the console still takes output. */
export interface ConsoleGuard {
  /** A write has failed: write nothing more to the stream. */
  readonly closed: boolean;
  /** Calls `listener` once, with the first failure; at once if the stream has already failed. */
  onClosed(listener: (error: Error) => void): void;
}

type GuardedStream = Pick<NodeJS.EventEmitter, 'on'>;

/** One guard per stream: several bridges in one process share stdout. */
const guards = new WeakMap<GuardedStream, ConsoleGuard>();

/**
 * Keeps a failing stdout or stderr from ending the process. When the reader of a pipe goes away,
 * every write emits an `error`, and without a listener each one is an uncaught exception. Which
 * error it is doesn't matter: the bridge goes on without its console, the log file has everything.
 */
export function guardStream(stream: GuardedStream): ConsoleGuard {
  const known = guards.get(stream);
  if (known !== undefined) return known;

  let failure: Error | undefined;
  const listeners: ((error: Error) => void)[] = [];
  // `on`, not `once`: Node keeps stdout open after an error, so every later write fails again.
  stream.on('error', (error: Error) => {
    if (failure !== undefined) return;
    failure = error;
    for (const listener of listeners.splice(0)) listener(error);
  });
  const guard: ConsoleGuard = {
    get closed() {
      return failure !== undefined;
    },
    onClosed(listener) {
      if (failure === undefined) listeners.push(listener);
      else listener(failure);
    },
  };
  guards.set(stream, guard);
  return guard;
}

/** Guards stdout and stderr of this process. */
export function guardConsole(): void {
  guardStream(process.stdout);
  guardStream(process.stderr);
}
