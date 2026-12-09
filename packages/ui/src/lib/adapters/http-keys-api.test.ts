import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse, recordFetch } from '../../test/fetch.js';
import { HttpKeysApi } from './http-keys-api.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HttpKeysApi', () => {
  it('posts the keys with the capture options and its signal, and answers the capture', async () => {
    const capture = { status: 'silent', startSeq: 4, entries: [] };
    const calls = recordFetch(() => jsonResponse(capture));
    const signal = new AbortController().signal;
    const answer = await new HttpKeysApi('/ui/api/input/keys').pressAndCapture(
      'Insert+T',
      { quietForMs: 500 },
      signal,
    );
    expect(answer).toEqual(capture);
    expect(calls).toEqual([
      {
        url: '/ui/api/input/keys',
        method: 'POST',
        body: { keys: 'Insert+T', capture: { quietForMs: 500 } },
        signal,
      },
    ]);
  });
});
