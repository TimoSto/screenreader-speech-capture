import type { CallOptions } from '../../../domain/call-options.js';

/**
 * Runs one call under the caller's signal. Its requests get a signal of this call, so nothing of
 * them stays on the caller's, which may outlive many calls.
 */
export async function cancellable<T>(
  { signal }: CallOptions = {},
  run: (cancel: AbortSignal | undefined) => Promise<T>,
): Promise<T> {
  if (signal === undefined) return run(undefined);
  signal.throwIfAborted();
  const call = new AbortController();
  const giveUp = () => call.abort(signal.reason);
  signal.addEventListener('abort', giveUp, { once: true });
  try {
    return await run(call.signal);
  } finally {
    signal.removeEventListener('abort', giveUp);
  }
}
