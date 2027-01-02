import type http from 'node:http';
import { PassThrough } from 'node:stream';
import {
  ClickRequestSchema,
  FocusRequestSchema,
  KeysRequestSchema,
  MarkerRequestSchema,
  StartSessionRequestSchema,
} from '@screenreader-speech-capture/shared';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../../domain/errors.js';
import {
  booleanParam,
  checkQuery,
  intParam,
  fieldsOnly,
  jsonBody,
  lastEventId,
  requireJson,
  requireNoBody,
  sessionParam,
  typedBody,
} from './request.js';

const url = (query: string) => new URL(`http://bridge/x?${query}`);
const refused = (field: string) =>
  expect.objectContaining({ kind: 'invalid', details: { field } }) as Error;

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
      expect.objectContaining({ kind: 'invalid', details: { field: 'n' } }) as Error,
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
        expect.objectContaining({
          code: 'UNSUPPORTED_MEDIA_TYPE',
          details: { field: 'content-type' },
        }) as Error,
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
          kind: 'invalid',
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
  const string = { type: 'string' };
  const optional = { type: 'optional', wrapped: string };
  const schema = {
    entries: {
      name: string,
      run: optional,
      capture: {
        type: 'optional',
        wrapped: { type: 'strict_object', entries: { quietForMs: optional } },
      },
    },
  };

  const read = (text: string) => {
    const { stream, req } = incoming({ 'content-type': 'application/json' });
    stream.end(text);
    return jsonBody(req, fieldsOnly(schema));
  };

  it.each([
    {},
    { name: 'a', run: null },
    { capture: {} },
    { capture: { quietForMs: 1 } },
    // `fieldsOnly` leaves the types to the application.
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

describe('typedBody', () => {
  const capture = { quietForMs: 100, firstWithinMs: 0, timeoutMs: 0, settleMs: 0 };

  it.each([
    ['focus', FocusRequestSchema, { target: 'playwright', title: 't' }],
    ['click', ClickRequestSchema, { x: 1, y: 2, button: 'left', mark: false, capture }],
    [
      'keys',
      KeysRequestSchema,
      { keys: ['a'], delayMs: 0, expectedTarget: 'playwright', mark: false, capture },
    ],
    ['session', StartSessionRequestSchema, { name: 'n', run: 'r', replace: false }],
    ['marker', MarkerRequestSchema, { label: 'l', level: 'error' }],
  ])('accepts a full %s request', (_name, schema, body) => {
    expect(Object.keys(body)).toEqual(Object.keys(schema.entries));
    expect(typedBody(schema, body)).toBe(body);
  });

  it('accepts optional fields left out and a nullable one set to null', () => {
    expect(() => typedBody(KeysRequestSchema, { keys: 'a', capture: {} })).not.toThrow();
    expect(() => typedBody(StartSessionRequestSchema, { name: 'n', run: null })).not.toThrow();
  });

  it('leaves ranges and lengths to the use case', () => {
    expect(() => typedBody(KeysRequestSchema, { keys: [], delayMs: -1.5 })).not.toThrow();
    expect(() => typedBody(MarkerRequestSchema, { label: '' })).not.toThrow();
  });

  const click = { x: 1, y: 2 };
  it.each([
    [MarkerRequestSchema, {}, 'label', 'is required'],
    [StartSessionRequestSchema, { name: 'n', run: 1 }, 'run', 'must be a string'],
    [ClickRequestSchema, { ...click, x: '1' }, 'x', 'must be a number'],
    [ClickRequestSchema, { ...click, x: Infinity }, 'x', 'must be a number'],
    [ClickRequestSchema, { ...click, button: 'up' }, 'button', 'must be left, right or middle'],
    [ClickRequestSchema, { ...click, button: null }, 'button', 'must be a string'],
    [FocusRequestSchema, { target: 'x' }, 'target', 'must be playwright'],
    [KeysRequestSchema, { keys: ['a', 1] }, 'keys', 'must be a string or an array of strings'],
    [ClickRequestSchema, { ...click, capture: [] }, 'capture', 'must be an object'],
    [ClickRequestSchema, { ...click, capture: null }, 'capture', 'must be an object'],
    [
      ClickRequestSchema,
      { ...click, capture: [{ quietForMs: 1 }] },
      'capture',
      'must be an object',
    ],
    [ClickRequestSchema, { ...click, zz: 1 }, 'zz', 'unknown field'],
    // A range violation earlier in the schema doesn't hide a type error.
    [ClickRequestSchema, { x: 1.5, y: '2' }, 'y', 'must be a number'],
    [
      ClickRequestSchema,
      { ...click, capture: { settleMs: '1' } },
      'capture.settleMs',
      'must be a number',
    ],
  ])('names the field and its type (%#)', (schema, body, field, message) => {
    expect(() => typedBody(schema, body)).toThrow(
      expect.objectContaining({
        message: expect.stringContaining(message) as string,
        details: { field },
      }) as Error,
    );
  });

  it('names the first wrong field in the order of the schema', () => {
    expect(() => typedBody(ClickRequestSchema, { button: 1, y: '2', x: '1' })).toThrow(
      refused('x'),
    );
  });

  it('refuses a body that is not an object', () => {
    for (const body of [undefined, null, 'x', []]) {
      expect(() => typedBody(MarkerRequestSchema, body)).toThrow(refused('body'));
    }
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

describe('a body the client gave up sending', () => {
  it("is refused as the request's fault, not reported as an internal error", async () => {
    const req = Object.assign(new PassThrough(), {
      headers: { 'content-type': 'application/json' },
    }) as unknown as http.IncomingMessage & PassThrough;
    const body = jsonBody(req, fieldsOnly(MarkerRequestSchema));
    req.write('{"label":');
    req.destroy(Object.assign(new Error('aborted'), { code: 'ECONNRESET' }));
    await expect(body).rejects.toEqual(refused('body'));
  });
});

describe('a chunked body that grows too large', () => {
  it('is still refused as too large', async () => {
    const req = Object.assign(new PassThrough(), {
      headers: { 'content-type': 'application/json' },
    }) as unknown as http.IncomingMessage & PassThrough;
    const body = jsonBody(req, fieldsOnly(MarkerRequestSchema));
    req.end(Buffer.alloc(1024 * 1024 + 1));
    await expect(body).rejects.toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
  });
});
