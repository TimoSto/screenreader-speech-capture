import type { ErrorCode } from '@screenreader-speech-capture/shared';
import {
  BridgeHttpError,
  INVALID_RESPONSE,
  type BridgeErrorKind,
  type BridgeHttpErrorDetails,
} from '../../../domain/errors.js';

/** The kind of every error code of the API: a new code doesn't compile without one. */
const ERROR_KIND: Record<ErrorCode, BridgeErrorKind> = {
  INVALID_REQUEST: 'rejected',
  NOT_FOUND: 'not-found',
  FORBIDDEN: 'rejected',
  INPUT_DISABLED: 'input-disabled',
  // Not `unavailable`: it takes a change on the bridge's machine, not only a moment.
  FOCUS_FAILED: 'rejected',
  WRONG_WINDOW: 'rejected',
  CONFIG_FILE_UNUSABLE: 'rejected',
  SESSION_RUNNING: 'rejected',
  SERVICE_UNAVAILABLE: 'unavailable',
  PAYLOAD_TOO_LARGE: 'rejected',
  UNSUPPORTED_MEDIA_TYPE: 'rejected',
  INTERNAL: 'failed',
};

/**
 * A {@link BridgeHttpError} of this adapter. Only here is its `kind` derived from code and status.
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
  return isErrorCode(code) ? ERROR_KIND[code] : kindOfStatus(status);
}

function isErrorCode(code: string): code is ErrorCode {
  return Object.hasOwn(ERROR_KIND, code);
}

/** For an answer without a code this client knows: a proxy's, or a newer bridge's. */
function kindOfStatus(status: number): BridgeErrorKind {
  if (status === 404) return 'not-found';
  // 408 and 429 are a proxy's "not now": the same request can work a moment later.
  if (status === 408 || status === 429 || status === 503) return 'unavailable';
  return status >= 400 && status < 500 ? 'rejected' : 'failed';
}
