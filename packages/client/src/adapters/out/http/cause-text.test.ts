import { describe, expect, it } from 'vitest';
import { causeText } from './cause-text.js';

describe('causeText', () => {
  it('names the socket error fetch wraps', () => {
    const cause = Object.assign(new TypeError('fetch failed'), {
      cause: { code: 'ECONNREFUSED' },
    });
    expect(causeText(cause)).toBe('ECONNREFUSED');
  });

  it("gives the wrapped error's message, else the error's own", () => {
    expect(causeText(new TypeError('fetch failed', { cause: new Error('bad port') }))).toBe(
      'bad port',
    );
    expect(causeText(new Error('timed out'))).toBe('timed out');
    expect(causeText('not an error')).toBeUndefined();
  });
});
