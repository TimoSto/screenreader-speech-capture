import {
  BridgeHttpError,
  INVALID_RESPONSE,
  type BridgeErrorKind,
  type BridgeHttpErrorDetails,
} from '../../../domain/errors.js';

/**
 * A {@link BridgeHttpError} of this adapter. Only here is its `kind` derived from status and code.
 */
export function httpError(
  status: number,
  code: string,
  message: string,
  options: Omit<BridgeHttpErrorDetails, 'kind'> = {},
): BridgeHttpError {
  return new BridgeHttpError(status, code, message, { ...options, kind: kindOf(status, code) });
}

function kindOf(status: number, code: string): BridgeErrorKind {
  if (code === INVALID_RESPONSE) return 'invalid-response';
  if (status === 404 || code === 'NOT_FOUND') return 'not-found';
  if (code === 'INPUT_DISABLED') return 'input-disabled';
  // A proxy's "not now": the same request can work a moment later.
  if (status === 408 || status === 429) return 'unavailable';
  if (status >= 400 && status < 500) return 'rejected';
  return status === 503 ? 'unavailable' : 'failed';
}
