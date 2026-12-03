/**
 * Error codes of the application. The HTTP adapter maps them to status codes. Must be the same
 * set as `ERROR_CODES` in the API contract (packages/shared): the bridge is the only producer of
 * those codes. `adapters/in/http/errors.test.ts` checks it at type level.
 */
export type ErrorCode =
  | 'INVALID_REQUEST'
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'INPUT_DISABLED'
  | 'FOCUS_FAILED'
  | 'WRONG_WINDOW'
  | 'SERVICE_UNAVAILABLE'
  | 'INTERNAL';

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

/** Why a listener can't use its port. */
export type PortUnavailableReason = 'in-use' | 'denied';

/**
 * A listener can't use its port: something else listens on it (`EADDRINUSE`), or the system
 * doesn't allow it (`EACCES`, for example a port in a Windows excluded port range). Startup may
 * ask for another TCP port then (docs/implementation/tcp-capture.md#listening-and-connections).
 */
export class PortUnavailableError extends Error {
  override readonly name = 'PortUnavailableError';

  constructor(
    message: string,
    readonly port: number,
    readonly reason: PortUnavailableReason,
  ) {
    super(message);
  }
}
