/**
 * Error codes of the application. The HTTP adapter maps them to status codes and adds its own
 * (`HttpErrorCode`). Together they must be `ERROR_CODES` of the API contract (packages/shared):
 * the bridge is the only producer of those codes. `adapters/in/http/errors.test.ts` checks it at
 * type level.
 */
export type ErrorCode =
  | 'INVALID_REQUEST'
  | 'NOT_FOUND'
  | 'INPUT_DISABLED'
  | 'FOCUS_FAILED'
  | 'WRONG_WINDOW'
  | 'SERVICE_UNAVAILABLE';

/** An expected error with a stable code, for example a bad request. */
export class AppError extends Error {
  override readonly name = 'AppError';

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/** `INVALID_REQUEST` for one field. */
export function invalidField(field: string, message: string): AppError {
  return new AppError('INVALID_REQUEST', `${field}: ${message}`, { field });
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
