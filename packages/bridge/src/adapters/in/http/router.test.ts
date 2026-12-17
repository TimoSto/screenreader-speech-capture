import type http from 'node:http';
import { PassThrough } from 'node:stream';
import { MarkerRequestSchema } from '@screenreader-speech-capture/shared';
import { describe, expect, it, vi } from 'vitest';
import { fieldsOnly, typed } from './request.js';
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
        kind: 'not-found',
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
      expect.objectContaining({ kind: 'invalid', details: { field } }) as Error,
    );
    expect(handler).not.toHaveBeenCalled();
  });

  describe('with a body', () => {
    const post = (json: string) => {
      const req = Object.assign(new PassThrough(), {
        headers: { 'content-type': 'application/json' },
      });
      req.end(json);
      return { ...context(), req: req as unknown as http.IncomingMessage };
    };

    it('hands a typed body to the handler', async () => {
      const labels: string[] = [];
      const router = new Router().add('POST', '/a', { body: typed(MarkerRequestSchema) }, (c) => {
        // Compiles only because `body` has the type of the schema.
        labels.push(c.body.label);
      });
      await router.find('POST', '/a')(post('{"label":"x"}'));
      expect(labels).toEqual(['x']);
    });

    it.each([
      ['{"label":1}', 'label'],
      ['{"lable":"x"}', 'lable'],
      ['{}', 'label'],
    ])('does not run the handler of a typed body for %s', async (json, field) => {
      const handler = vi.fn();
      const router = new Router().add('POST', '/a', { body: typed(MarkerRequestSchema) }, handler);
      await expect(router.find('POST', '/a')(post(json))).rejects.toThrow(
        expect.objectContaining({ kind: 'invalid', details: { field } }) as Error,
      );
      expect(handler).not.toHaveBeenCalled();
    });

    it('leaves the types to the handler with fieldsOnly, but not unknown fields', async () => {
      const handler = vi.fn();
      const body = fieldsOnly(MarkerRequestSchema);
      const router = new Router().add('POST', '/a', { body }, handler);
      await router.find('POST', '/a')(post('{"label":1}'));
      expect(handler).toHaveBeenCalledWith(expect.objectContaining({ body: { label: 1 } }));
      await expect(router.find('POST', '/a')(post('{"lable":1}'))).rejects.toThrow('lable');
    });
  });

  it('lists its routes with what they accept', () => {
    const router = new Router('/api').add('GET', '/a', { query: ['n'] }, () => {});
    expect(router.list()).toEqual([{ method: 'GET', path: '/a', accepts: { query: ['n'] } }]);
  });
});
