import type http from 'node:http';
import { ERROR_STATUS, type ErrorCode as ApiErrorCode } from '@screenreader-speech-capture/shared';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { MemoryLogger } from '../../../../test/fakes.js';
import { AppError, type ErrorKind } from '../../../domain/errors.js';
import { WrongWindowError } from '../../../domain/native-input.js';
import {
  AccessDeniedError,
  BodyRefusedError,
  type HttpErrorCode,
  KIND_CODE,
  sendError,
} from './errors.js';

/** Just enough of a response for `sendJson`. */
class FakeResponse {
  status: number | undefined;
  body: unknown;
  headersSent = false;
  destroyed = false;
  writeHead(status: number) {
    this.status = status;
    return this;
  }
  end(data: string) {
    this.body = JSON.parse(data);
  }
  destroy() {
    this.destroyed = true;
  }
}

function send(error: unknown, res = new FakeResponse()) {
  const logger = new MemoryLogger();
  sendError(res as unknown as http.ServerResponse, error, logger);
  return { res, logger };
}

describe('error codes', () => {
  // The bridge raises every code of the API contract and no other one. A code missing on either
  // side fails `pnpm typecheck`.
  it('are, with those of the HTTP adapter, the ones of the API contract', () => {
    expectTypeOf<(typeof KIND_CODE)[ErrorKind] | HttpErrorCode>().toEqualTypeOf<ApiErrorCode>();
  });
});

describe('sendError', () => {
  const kinds = Object.keys(KIND_CODE) as ErrorKind[];

  it('sends a refused request as FORBIDDEN', () => {
    const { res } = send(new AccessDeniedError('nope', { host: 'x' }));
    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      error: { code: 'FORBIDDEN', message: 'nope', details: { host: 'x' } },
    });
  });

  it.each([
    ['UNSUPPORTED_MEDIA_TYPE', 'content-type', 415],
    ['PAYLOAD_TOO_LARGE', 'body', 413],
  ] as const)('sends a refused body as %s, naming %s', (code, field, status) => {
    const { res } = send(new BodyRefusedError(code, field, 'nope'));
    expect(res.status).toBe(status);
    expect(res.body).toEqual({ error: { code, message: `${field}: nope`, details: { field } } });
  });

  it.each(kinds)('sends the kind %s with the code, status and message of the contract', (kind) => {
    const code = KIND_CODE[kind];
    const { res } = send(new AppError(kind, 'nope'));
    expect(res.status).toBe(ERROR_STATUS[code]);
    expect(res.body).toEqual({ error: { code, message: 'nope' } });
  });

  it('keeps the details', () => {
    const { res } = send(new AppError('invalid', 'x: bad', { field: 'x' }));
    expect(res.body).toEqual({
      error: { code: 'INVALID_REQUEST', message: 'x: bad', details: { field: 'x' } },
    });
  });

  it.each([
    [
      'the window in front',
      { pid: 7, title: 'Terminal' },
      { window: { pid: 7, title: 'Terminal' } },
    ],
    ['none in front', null, { window: null }],
    ['a window it could not read', undefined, {}],
  ])('sends only the details of the API for a wrong window: %s', (_name, window, sent) => {
    // A field the domain might get later must not reach the API by itself.
    const front = window && { ...window, handle: 42 };
    const error = new WrongWindowError('1 of 2 chords sent: no', {
      expectedTarget: 'playwright',
      sentChords: 1,
      totalChords: 2,
      window: front,
    });
    expect(send(error).res.body).toEqual({
      error: {
        code: 'WRONG_WINDOW',
        message: '1 of 2 chords sent: no',
        details: { expectedTarget: 'playwright', sentChords: 1, totalChords: 2, ...sent },
      },
    });
  });

  it('answers anything else as INTERNAL and logs it, without leaking it', () => {
    const { res, logger } = send(new Error('disk on fire'));
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: 'INTERNAL', message: 'Internal error, see the bridge log' },
    });
    expect(logger.lines[0]).toMatch(/^error internal error: Error: disk on fire/);
  });

  it('closes a response whose headers were already sent', () => {
    const started = Object.assign(new FakeResponse(), { headersSent: true });
    const { res } = send(new AppError('not-found', 'gone'), started);
    expect(res.destroyed).toBe(true);
    expect(res.status).toBeUndefined();
  });
});
