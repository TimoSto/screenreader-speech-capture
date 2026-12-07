import { describe, expect, it } from 'vitest';
import { errorDetail, errorMessage, toError } from './error-text.js';

describe('error texts', () => {
  it('takes the message of an error, and any other value as text', () => {
    expect(errorMessage(new TypeError('boom'))).toBe('boom');
    expect(errorMessage('plain')).toBe('plain');
    expect(errorMessage(undefined)).toBe('undefined');
  });

  it('adds the stack in the detail, if there is one', () => {
    expect(errorDetail(new TypeError('boom'))).toMatch(/^TypeError: boom\n +at /);
    expect(errorDetail(Object.assign(new Error('boom'), { stack: undefined }))).toBe('Error: boom');
    expect(errorDetail(42)).toBe('42');
  });
});

describe('toError', () => {
  it('keeps an error and wraps anything else', () => {
    const error = new Error('boom');
    expect(toError(error)).toBe(error);
    expect(toError('plain').message).toBe('plain');
  });
});
