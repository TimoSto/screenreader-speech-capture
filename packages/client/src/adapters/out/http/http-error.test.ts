import { describe, expect, it } from 'vitest';
import { httpError } from './http-error.js';

describe('httpError', () => {
  it.each([
    [400, 'INVALID_REQUEST', 'rejected'],
    [409, 'WRONG_WINDOW', 'rejected'],
    [404, 'NOT_FOUND', 'not-found'],
    [404, 'HTTP_ERROR', 'not-found'],
    [409, 'INPUT_DISABLED', 'input-disabled'],
    [503, 'SERVICE_UNAVAILABLE', 'unavailable'],
    [408, 'HTTP_ERROR', 'unavailable'],
    [429, 'HTTP_ERROR', 'unavailable'],
    [500, 'INTERNAL', 'failed'],
    [502, 'HTTP_ERROR', 'failed'],
    [200, 'INVALID_RESPONSE', 'invalid-response'],
    [404, 'INVALID_RESPONSE', 'invalid-response'],
    // A known code decides, whatever the status.
    [400, 'INPUT_DISABLED', 'input-disabled'],
    // A code this client doesn't know is read by its status, also one that names an object member.
    [409, 'SOMETHING_NEW', 'rejected'],
    [503, 'toString', 'unavailable'],
  ])('reads %i %s as %s', (status, code, kind) => {
    expect(httpError(status, code, 'message')).toMatchObject({ status, code, kind });
  });
});
