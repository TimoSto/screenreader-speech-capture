// How bridge, client and UI turn what was thrown into text. Not part of the API contract, but
// without dependencies and needed in every core, so it lives with the rules all of them import
// (docs/implementation/decisions.md#the-error-texts-live-in-sharedrules).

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
