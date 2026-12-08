/**
 * What went wrong, in the application's own words. Driving adapters map a kind to their protocol:
 * the HTTP adapter to the codes of the API contract (`adapters/in/http/errors.ts`).
 */
export type ErrorKind =
  'invalid' | 'not-found' | 'input-disabled' | 'focus-failed' | 'wrong-window' | 'unavailable';

/** An expected error of a stable kind, for example a bad request. */
export class AppError extends Error {
  override readonly name = 'AppError';

  constructor(
    readonly kind: ErrorKind,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/** `invalid` for one field. */
export function invalidField(field: string, message: string): AppError {
  return new AppError('invalid', `${field}: ${message}`, { field });
}
