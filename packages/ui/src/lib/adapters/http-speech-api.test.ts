import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse, recordFetch } from '../../test/fetch.js';
import { HttpSpeechApi } from './http-speech-api.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

const api = new HttpSpeechApi('/ui/api/markers', '/ui/api/speech');

describe('HttpSpeechApi', () => {
  it('posts a marker', async () => {
    const calls = recordFetch(() => jsonResponse({ seq: 1 }, 201));
    await api.addMarker('step 3');
    expect(calls).toMatchObject([
      { url: '/ui/api/markers', method: 'POST', body: { label: 'step 3' } },
    ]);
  });

  it('clears one scope, or everything', async () => {
    const calls = recordFetch();
    await api.clear(7);
    await api.clear('none');
    await api.clearAll();
    expect(calls.map(({ method, url }) => `${method} ${url}`)).toEqual([
      'DELETE /ui/api/speech?session=7',
      'DELETE /ui/api/speech?session=none',
      'DELETE /ui/api/speech',
    ]);
  });

  it("rejects with the route's message", async () => {
    recordFetch(() => jsonResponse({ message: 'Invalid marker at label: empty' }, 400));
    await expect(api.addMarker('')).rejects.toThrow('Invalid marker at label: empty');
  });
});
