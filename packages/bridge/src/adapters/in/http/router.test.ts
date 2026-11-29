import type http from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { type RequestContext, Router } from './router.js';

/** A request without a body. */
const context = (query = ''): RequestContext => ({
  req: { headers: {} } as http.IncomingMessage,
  res: {} as http.ServerResponse,
  url: new URL(`http://bridge/a${query}`),
});

describe('Router', () => {
  it('finds handlers by method and exact path, NOT_FOUND otherwise', async () => {
    const handler = vi.fn();
    const router = new Router().add('GET', '/a', {}, handler);
    await router.find('GET', '/a')(context());
    expect(handler).toHaveBeenCalledOnce();
    expect(() => router.find('POST', '/a')).toThrow('Unknown endpoint POST /a');
    expect(() => router.find('GET', '/a/')).toThrow(
      expect.objectContaining({
        code: 'NOT_FOUND',
        details: { endpoint: 'GET /a/' },
      }) as Error,
    );
  });

  it('registers paths relative to its prefix', async () => {
    const handler = vi.fn();
    const router = new Router('/api').add('GET', '/a', {}, handler);
    await router.find('GET', '/api/a')(context());
    expect(handler).toHaveBeenCalledOnce();
    expect(() => router.find('GET', '/a')).toThrow('Unknown endpoint GET /a');
  });

  it('runs the handler with the query parameters its route accepts', async () => {
    const handler = vi.fn();
    const router = new Router().add('GET', '/a', { query: ['n'] }, handler);
    await router.find('GET', '/a')(context('?n=1'));
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({ body: undefined }));
  });

  it.each([
    [{}, '?n=1', 'n'],
    [{ query: ['n'] }, '?m=1', 'm'],
  ])('does not run the handler of %j for %s', async (accepts, query, field) => {
    const handler = vi.fn();
    const router = new Router().add('GET', '/a', accepts, handler);
    await expect(router.find('GET', '/a')(context(query))).rejects.toThrow(
      expect.objectContaining({ code: 'INVALID_REQUEST', details: { field } }) as Error,
    );
    expect(handler).not.toHaveBeenCalled();
  });

  it('lists its routes with what they accept', () => {
    const router = new Router('/api').add('GET', '/a', { query: ['n'] }, () => {});
    expect(router.list()).toEqual([{ method: 'GET', path: '/a', accepts: { query: ['n'] } }]);
  });
});
