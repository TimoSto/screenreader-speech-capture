import { vi } from 'vitest';

export interface FetchCall {
  url: string;
  method: string;
  /** The parsed JSON body, `undefined` without one. */
  body: unknown;
  signal: AbortSignal | null | undefined;
}

/** A JSON answer, as the UI's routes give one. */
export const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * Replaces the global `fetch` (undo with `vi.unstubAllGlobals()`): records every call and answers
 * each with `answer()`.
 */
export function recordFetch(
  answer: () => Response = () => new Response(null, { status: 204 }),
): FetchCall[] {
  const calls: FetchCall[] = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    calls.push({
      url,
      method: init.method ?? 'GET',
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      signal: init.signal,
    });
    return Promise.resolve(answer());
  });
  return calls;
}
