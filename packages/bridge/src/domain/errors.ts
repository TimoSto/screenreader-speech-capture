/**
 * What went wrong, in the application's own words. Driving adapters map a kind to their protocol:
 * the HTTP adapter to the codes of the API contract (`adapters/in/http/errors.ts`).
 */
export type ErrorKind =
  | 'invalid'
  | 'not-found'
  | 'input-disabled'
  | 'focus-failed'
  | 'wrong-window'
  | 'config-file'
  | 'session-running'
  | 'unavailable';

/**
 * An expected error of a stable kind, for example a bad request. `details` names what it is about
 * (the field, the session, the target), and driving adapters may pass it on as it is. So it holds
 * only plain values: an error with more to say is a class of its own, which the adapter maps
 * (`WrongWindowError`).
 */
export class AppError extends Error {
  override readonly name = 'AppError';

  constructor(
    readonly kind: ErrorKind,
    message: string,
    readonly details?: Readonly<Record<string, string | number>>,
  ) {
    super(message);
  }
}

/**
 * The bridge is shutting down: the reason of its shutdown signal, which pending requests (waits,
 * captures, input) end with, and the answer to a request that comes too late.
 */
export const shuttingDown = () => new AppError('unavailable', 'The bridge is shutting down');

/** `invalid` for one field. */
export function invalidField(field: string, message: string): AppError {
  return new AppError('invalid', `${field}: ${message}`, { field });
}
