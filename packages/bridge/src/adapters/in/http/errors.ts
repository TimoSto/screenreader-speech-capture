import { errorDetail } from '@screenreader-speech-capture/shared/rules';
import http from 'node:http';
import type { Duplex } from 'node:stream';
import {
  ERROR_STATUS,
  type ErrorBodyDto,
  type ErrorCode as ApiErrorCode,
} from '@screenreader-speech-capture/shared';
import type { Logger } from '../../../application/ports/out/logger.js';
import { AppError, type ErrorKind } from '../../../domain/errors.js';
import { WrongWindowError } from '../../../domain/native-input.js';
import { toWrongWindowDetails } from './dto/input.js';
import { sendJson } from './response.js';

/** The code of the API contract for each kind of application error. */
export const KIND_CODE: Record<ErrorKind, ApiErrorCode> = {
  invalid: 'INVALID_REQUEST',
  'not-found': 'NOT_FOUND',
  unavailable: 'SERVICE_UNAVAILABLE',
  'input-disabled': 'INPUT_DISABLED',
  'focus-failed': 'FOCUS_FAILED',
  'wrong-window': 'WRONG_WINDOW',
  'config-file': 'CONFIG_FILE_UNUSABLE',
  'session-running': 'SESSION_RUNNING',
};

/**
 * The error codes only the HTTP API has: a request refused for where it comes from, for its media
 * type or its size, and a failure nobody expected.
 */
export type HttpErrorCode =
  'FORBIDDEN' | 'PAYLOAD_TOO_LARGE' | 'UNSUPPORTED_MEDIA_TYPE' | 'INTERNAL';

/**
 * A request refused because of where it comes from (Host, Origin or Sec-Fetch-Site header):
 * `FORBIDDEN`.
 */
export class AccessDeniedError extends Error {
  override readonly name = 'AccessDeniedError';
  readonly code = 'FORBIDDEN' satisfies HttpErrorCode;

  constructor(
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/**
 * A body refused before it is looked at: not declared as JSON (`UNSUPPORTED_MEDIA_TYPE`, 415) or
 * too large (`PAYLOAD_TOO_LARGE`, 413). `details.field` names the header or the body.
 */
export class BodyRefusedError extends Error {
  override readonly name = 'BodyRefusedError';
  readonly details: Record<string, unknown>;

  constructor(
    readonly code: 'PAYLOAD_TOO_LARGE' | 'UNSUPPORTED_MEDIA_TYPE',
    field: 'body' | 'content-type',
    message: string,
  ) {
    super(`${field}: ${message}`);
    this.details = { field };
  }
}

/**
 * The error body every endpoint uses (docs/usage/http-api.md#errors) and its status. An `AppError` gets the code of its kind
 * (`KIND_CODE`); `AccessDeniedError` and `BodyRefusedError` keep their code. Anything else is `INTERNAL`, with the details in the bridge log only.
 */
function errorResponse(error: unknown, logger: Logger): { status: number; body: ErrorBodyDto } {
  let body: ErrorBodyDto;
  if (
    error instanceof AppError ||
    error instanceof AccessDeniedError ||
    error instanceof BodyRefusedError
  ) {
    const code = error instanceof AppError ? KIND_CODE[error.kind] : error.code;
    body = { error: { code, message: error.message } };
    const details = error instanceof WrongWindowError ? toWrongWindowDetails(error) : error.details;
    if (details !== undefined) body.error.details = details;
  } else {
    logger.error(`internal error: ${errorDetail(error)}`);
    body = { error: { code: 'INTERNAL', message: 'Internal error, see the bridge log' } };
  }
  return { status: ERROR_STATUS[body.error.code], body };
}

export function sendError(res: http.ServerResponse, error: unknown, logger: Logger): void {
  const { status, body } = errorResponse(error, logger);
  if (res.headersSent) {
    // For example an SSE stream that already started: nothing sensible left to send.
    res.destroy();
    return;
  }
  sendJson(res, status, body);
}

/**
 * The same answer on the raw socket of a WebSocket upgrade, which has no `ServerResponse`, then
 * closes it.
 */
export function sendSocketError(socket: Duplex, error: unknown, logger: Logger): void {
  const { status, body } = errorResponse(error, logger);
  const data = JSON.stringify(body);
  socket.end(
    `HTTP/1.1 ${status} ${http.STATUS_CODES[status] ?? 'Error'}\r\n` +
      'content-type: application/json; charset=utf-8\r\n' +
      `content-length: ${Buffer.byteLength(data)}\r\n` +
      'connection: close\r\n\r\n' +
      data,
    // Destroyed once written: a client that keeps its side open must not hold the socket (Node no
    // longer counts it among the server's HTTP connections, so a stop would wait for it).
    () => socket.destroy(),
  );
}
