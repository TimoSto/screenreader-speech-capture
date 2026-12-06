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

/** `error` as an `Error`: what is thrown need not be one. */
export function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

/** What `error` says: its message, or the value as text. For failures that are expected. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** `error` with its stack, for a log line or report about a failure nobody expected. */
export function errorDetail(error: unknown): string {
  return error instanceof Error ? (error.stack ?? String(error)) : String(error);
}

/** A setting from flags, the environment or the config file is invalid. Nothing was started. */
export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

/**
 * A start failure whose message already says what to do (a busy port, an address this machine
 * doesn't have): it is logged without a stack.
 */
export class StartupError extends Error {
  override readonly name: string = 'StartupError';
}
