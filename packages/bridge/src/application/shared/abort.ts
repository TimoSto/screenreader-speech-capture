import { AppError } from '../../domain/errors.js';

/** The error an aborted signal ends a pending request with: its reason, if that is an error. */
export function abortReason(signal: AbortSignal): Error {
  const reason: unknown = signal.reason;
  return reason instanceof Error ? reason : new Error('The request was aborted');
}

/**
 * The reason of the bridge's shutdown signal, which pending requests (waits, captures, input) end
 * with.
 */
export const shuttingDown = () =>
  new AppError('SERVICE_UNAVAILABLE', 'The bridge is shutting down');

/**
 * The signal of one request: aborts with the reason of the first of `signals` that aborts, or at
 * once if one already has (then the first of them in the list). `undefined` ones are skipped.
 * `dispose` takes the listeners off them again: call it when the request ends, or a long-lived
 * signal such as the shutdown's keeps them. Not `AbortSignal.any`, which keeps memory for every
 * signal made of a long-lived one (docs/implementation/decisions.md#one-shutdown-signal).
 */
export function linkSignals(...signals: (AbortSignal | undefined)[]): {
  signal: AbortSignal;
  dispose: () => void;
} {
  const controller = new AbortController();
  const removers: (() => void)[] = [];
  for (const source of signals) {
    if (source === undefined) continue;
    const abort = () => controller.abort(abortReason(source));
    if (source.aborted) {
      abort();
      break;
    }
    source.addEventListener('abort', abort, { once: true });
    removers.push(() => source.removeEventListener('abort', abort));
  }
  return {
    signal: controller.signal,
    dispose: () => {
      for (const remove of removers) remove();
    },
  };
}
