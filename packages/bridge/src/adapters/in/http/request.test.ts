import type http from 'node:http';
import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../../domain/errors.js';
import {
  booleanParam,
  checkQuery,
  intParam,
  jsonBody,
  lastEventId,
  nullableStringField,
  requireJson,
  requireNoBody,
  sessionParam,
  stringField,
} from './request.js';

const url = (query: string) => new URL(`http://bridge/x?${query}`);
const refused = (field: string) =>
  expect.objectContaining({ code: 'INVALID_REQUEST', details: { field } }) as Error;

describe('checkQuery', () => {
  it.each(['', '&', 'a=1', 'a=1&b=%20'])('accepts "%s"', (query) => {
    expect(() => checkQuery(url(query), ['a', 'b'])).not.toThrow();
  });

  it.each([
    ['c=1', 'c'],
    ['a=1&A=1', 'A'],
    ['__proto__=1', '__proto__'],
    ['a=1&a=2', 'a'],
    ['a=1&a=', 'a'],
    ['a=', 'a'],
    ['a', 'a'],
    ['=x', 'query'],
  ])('rejects "%s", naming %s', (query, field) => {
    expect(() => checkQuery(url(query), ['a', 'b'])).toThrow(refused(field));
  });

  it('says what the endpoint takes', () => {
    expect(() => checkQuery(url('c=1'), ['a', 'b'])).toThrow(
      'c: unknown query parameter (this endpoint takes: a, b)',
    );
    expect(() => checkQuery(url('c=1'), [])).toThrow(
      'c: unknown query parameter (this endpoint takes no query parameters)',
    );
  });
});

describe('intParam', () => {
  it('is undefined when missing', () => {
    expect(intParam(url(''), 'n')).toBeUndefined();
  });

  it('parses integers, leaving the range to the application', () => {
    expect(intParam(url('n=0'), 'n')).toBe(0);
    expect(intParam(url('n=-1'), 'n')).toBe(-1);
    expect(intParam(url('n=10000'), 'n')).toBe(10000);
  });

  it.each(['', '1.5', 'abc', '1e3', ' 1'])('rejects %s, naming the field', (value) => {
    expect(() => intParam(url(`n=${encodeURIComponent(value)}`), 'n')).toThrow(
      expect.objectContaining({ code: 'INVALID_REQUEST', details: { field: 'n' } }) as Error,
    );
  });
});

describe('booleanParam', () => {
  it('accepts 1/true/0/false and treats missing as undefined', () => {
    expect(booleanParam(url('b=1'), 'b')).toBe(true);
    expect(booleanParam(url('b=true'), 'b')).toBe(true);
    expect(booleanParam(url('b=0'), 'b')).toBe(false);
    expect(booleanParam(url('b=false'), 'b')).toBe(false);
    expect(booleanParam(url(''), 'b')).toBeUndefined();
    expect(() => booleanParam(url('b=yes'), 'b')).toThrow(AppError);
    expect(() => booleanParam(url('b='), 'b')).toThrow(AppError);
  });
});

describe('requireJson', () => {
  const request = (type?: string) =>
    ({ headers: type === undefined ? {} : { 'content-type': type } }) as http.IncomingMessage;

  it('accepts application/json, with parameters and in any case', () => {
    expect(() => requireJson(request('application/json'))).not.toThrow();
    expect(() => requireJson(request('Application/JSON; charset=utf-8'))).not.toThrow();
  });

  it.each([undefined, 'text/plain', 'application/x-www-form-urlencoded'])(
    'rejects %s, naming content-type',
    (type) => {
      expect(() => requireJson(request(type))).toThrow(
        expect.objectContaining({ details: { field: 'content-type' } }) as Error,
      );
    },
  );
});

describe('sessionParam', () => {
  it('accepts current, none and positive ids, and treats missing as undefined', () => {
    expect(sessionParam(url(''))).toBeUndefined();
    expect(sessionParam(url('session=current'))).toBe('current');
    expect(sessionParam(url('session=none'))).toBe('none');
    expect(sessionParam(url('session=7'))).toBe(7);
  });

  it.each(['', '0', '-1', '1.5', 'latest', 'None', 'null', '99999999999999999999'])(
    'rejects %s',
    (value) => {
      expect(() => sessionParam(url(`session=${value}`))).toThrow(
        expect.objectContaining({
          code: 'INVALID_REQUEST',
          details: { field: 'session' },
        }) as Error,
      );
    },
  );
});

/** A request that streams its body, with `headers`. */
function incoming(headers: http.IncomingHttpHeaders) {
  const stream = new PassThrough();
  return { stream, req: Object.assign(stream, { headers }) as unknown as http.IncomingMessage };
}

describe('jsonBody', () => {
  // The shape of a valibot object schema with an optional nested one and a nullable field.
  const schema = {
    entries: {
      name: {},
      run: { wrapped: {} },
      capture: { wrapped: { entries: { quietForMs: { wrapped: {} } } } },
    },
  };

  const read = (text: string) => {
    const { stream, req } = incoming({ 'content-type': 'application/json' });
    stream.end(text);
    return jsonBody(req, schema);
  };

  it.each([
    {},
    { name: 'a', run: null },
    { capture: {} },
    { capture: { quietForMs: 1 } },
    // Types are checked by the caller.
    { name: { any: 1 }, capture: 1 },
    { capture: [{ any: 1 }] },
  ])('accepts %j', async (body) => {
    await expect(read(JSON.stringify(body))).resolves.toEqual(body);
  });

  it.each([
    ['{"nme":"a"}', 'nme'],
    ['{"capture":{"quietFor":1}}', 'capture.quietFor'],
    ['{"__proto__":1}', '__proto__'],
    ['{"constructor":1}', 'constructor'],
    ['{"capture":{"toString":1}}', 'capture.toString'],
    ['null', 'body'],
    ['[]', 'body'],
    ['"a"', 'body'],
    ['1', 'body'],
  ])('rejects %s, naming %s', async (text, field) => {
    await expect(read(text)).rejects.toThrow(refused(field));
  });

  it('says which fields an object takes', async () => {
    await expect(read('{"capture":{"x":1}}')).rejects.toThrow(
      'capture.x: unknown field (capture takes: quietForMs)',
    );
  });
});

describe('requireNoBody', () => {
  it.each([{}, { 'content-length': '0' }])('accepts a request with %j', async (headers) => {
    await expect(requireNoBody(incoming(headers).req)).resolves.toBeUndefined();
  });

  it('rejects a declared body without reading it', async () => {
    const { stream, req } = incoming({ 'content-length': '2' });
    await expect(requireNoBody(req)).rejects.toThrow(refused('body'));
    expect(stream.readableFlowing).toBeNull();
  });

  it('accepts an empty chunked body', async () => {
    const { stream, req } = incoming({ 'transfer-encoding': 'chunked' });
    const checked = requireNoBody(req);
    stream.end();
    await expect(checked).resolves.toBeUndefined();
  });

  it('rejects a chunked body with data, and drops the rest of it', async () => {
    const { stream, req } = incoming({ 'transfer-encoding': 'chunked' });
    const checked = requireNoBody(req);
    stream.write('{');
    await expect(checked).rejects.toThrow(refused('body'));
    expect(stream.destroyed).toBe(false);
    expect(stream.readableFlowing).toBe(true);
  });

  it('rejects a chunked body that is cut off', async () => {
    const { stream, req } = incoming({ 'transfer-encoding': 'chunked' });
    const checked = requireNoBody(req);
    stream.destroy();
    await expect(checked).rejects.toThrow(refused('body'));
  });
});

describe('body fields', () => {
  const field = (name: string) => expect.objectContaining({ details: { field: name } }) as Error;

  it('reads a required string, treating a non-object body as missing', () => {
    expect(stringField({ label: 'x' }, 'label')).toBe('x');
    for (const body of [{}, { label: 1 }, null, 'label', ['x']]) {
      expect(() => stringField(body, 'label')).toThrow(field('label'));
    }
  });

  it('reads an optional string that may be null', () => {
    expect(nullableStringField({ run: 'r' }, 'run')).toBe('r');
    expect(nullableStringField({ run: null }, 'run')).toBeNull();
    expect(nullableStringField({}, 'run')).toBeUndefined();
    expect(() => nullableStringField({ run: 1 }, 'run')).toThrow(field('run'));
  });
});

describe('lastEventId', () => {
  const request = (id?: string) =>
    ({ headers: id === undefined ? {} : { 'last-event-id': id } }) as http.IncomingMessage;

  it('is null on a first connect and a seq on a reconnect', () => {
    expect(lastEventId(request())).toBeNull();
    expect(lastEventId(request(''))).toBeNull();
    expect(lastEventId(request('42'))).toBe(42);
  });

  it.each(['-1', 'abc', '1.5', '99999999999999999999'])('rejects %s', (value) => {
    expect(() => lastEventId(request(value))).toThrow(
      expect.objectContaining({ details: { field: 'Last-Event-ID' } }) as Error,
    );
  });
});
