import type http from 'node:http';
import { finished } from 'node:stream';
import { CLIENT_HEADER } from '@screenreader-speech-capture/shared';
import { invalidField } from '../../../domain/errors.js';
import type { SessionFilter } from '../../../domain/session.js';

// Parsing of the request: query parameters, headers and the JSON body. Syntax only.
// Nothing the bridge would ignore is accepted (docs/usage/http-api.md#requests).

const takes = (names: readonly string[], what: string) =>
  names.length === 0 ? `takes no ${what}s` : `takes: ${names.join(', ')}`;

/** Rejects a query parameter that isn't in `accepted`, is repeated or has no value. */
export function checkQuery(url: URL, accepted: readonly string[]): void {
  const seen = new Set<string>();
  for (const [name, value] of url.searchParams) {
    // `?=x` has no name to point at.
    const field = name === '' ? 'query' : name;
    if (!accepted.includes(name)) {
      throw invalidField(
        field,
        `unknown query parameter (this endpoint ${takes(accepted, 'query parameter')})`,
      );
    }
    if (seen.has(name)) throw invalidField(field, 'must be given only once');
    if (value === '') throw invalidField(field, 'must not be empty (leave it out instead)');
    seen.add(name);
  }
}

/**
 * An integer query parameter, `undefined` if it is missing. Only the syntax is checked here:
 * defaults and ranges are use-case rules, applied by the application.
 */
export function intParam(url: URL, name: string): number | undefined {
  const raw = url.searchParams.get(name);
  if (raw === null) return undefined;
  if (!/^-?\d+$/.test(raw)) throw invalidField(name, 'must be an integer');
  return Number(raw);
}

/** A string query parameter, `undefined` if it is missing. */
export function stringParam(url: URL, name: string): string | undefined {
  return url.searchParams.get(name) ?? undefined;
}

/** A boolean query parameter (`1` / `true` / `0` / `false`), `undefined` if it is missing. */
export function booleanParam(url: URL, name: string): boolean | undefined {
  const raw = url.searchParams.get(name);
  if (raw === null) return undefined;
  if (raw === '1' || raw === 'true') return true;
  if (raw === '0' || raw === 'false') return false;
  throw invalidField(name, 'must be 1, true, 0 or false');
}

/**
 * The `session` query parameter (an id, `current`, `active` or `none`), `undefined` if it is
 * missing.
 */
export function sessionParam(url: URL): SessionFilter | undefined {
  const raw = url.searchParams.get('session');
  if (raw === null) return undefined;
  if (raw === 'current' || raw === 'active' || raw === 'none') return raw;
  const id = /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(id) || id < 1) {
    throw invalidField('session', 'must be a session id, current, active or none');
  }
  return id;
}

const MAX_BODY_BYTES = 1024 * 1024;

/**
 * Rejects a body that isn't declared as `application/json`. Besides being the contract, this
 * keeps web pages from sending it cross-origin: a browser only sends a JSON content type after
 * a CORS preflight, which the bridge doesn't answer.
 */
export function requireJson(req: http.IncomingMessage): void {
  const type = (req.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase();
  if (type !== 'application/json') throw invalidField('content-type', 'must be application/json');
}

const tooLarge = () => invalidField('body', `must be at most ${MAX_BODY_BYTES} bytes`);

/** Reads the request body as JSON. */
async function readJson(req: http.IncomingMessage): Promise<unknown> {
  // Checked before reading, so the client gets the 400 instead of a reset connection. A chunked
  // body that grows too large is cut off while it is read.
  if (Number(req.headers['content-length'] ?? 0) > MAX_BODY_BYTES) throw tooLarge();
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw tooLarge();
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw invalidField('body', 'must be valid JSON');
  }
}

/**
 * The field names a JSON body may have: the `entries` of its valibot request schema in the API
 * contract, so there is no second list. A nested object is checked the same way. Arrays and unions
 * of objects aren't looked into: no request has one.
 */
export interface BodySchema {
  readonly entries: Readonly<Record<string, object>>;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The object schema of a field, behind `optional` or `nullable`; `undefined` for other types. */
function nestedSchema(entry: object): BodySchema | undefined {
  if ('entries' in entry) return entry as BodySchema;
  return 'wrapped' in entry ? nestedSchema(entry.wrapped as object) : undefined;
}

/** Rejects a field the schema doesn't have, naming it with its path (`capture.quietFor`). */
function checkFields(body: Record<string, unknown>, schema: BodySchema, path = ''): void {
  for (const [name, value] of Object.entries(body)) {
    // `hasOwn`, not `in`: `__proto__` and `constructor` are unknown fields too.
    const entry = Object.hasOwn(schema.entries, name) ? schema.entries[name] : undefined;
    if (entry === undefined) {
      const known = takes(Object.keys(schema.entries), 'field');
      const where = path === '' ? 'this endpoint' : path.slice(0, -1);
      throw invalidField(`${path}${name}`, `unknown field (${where} ${known})`);
    }
    // A value that isn't an object is left to the field's type check.
    const nested = nestedSchema(entry);
    if (nested && isObject(value)) checkFields(value, nested, `${path}${name}.`);
  }
}

/**
 * The JSON body of a POST/PUT: checks the content type, reads it, and rejects anything but an
 * object with fields of `schema`. The fields' types are checked by the caller.
 */
export async function jsonBody(
  req: http.IncomingMessage,
  schema: BodySchema,
): Promise<Record<string, unknown>> {
  requireJson(req);
  const body = await readJson(req);
  if (!isObject(body)) throw invalidField('body', 'must be a JSON object');
  checkFields(body, schema);
  return body;
}

/**
 * Rejects a body on an endpoint that takes none. A refused body isn't read here: Node discards it
 * after the answer, so the client gets the 400 instead of a reset connection.
 */
export function requireNoBody(req: http.IncomingMessage): Promise<void> {
  const notEmpty = () => invalidField('body', 'must be empty: this endpoint takes none');
  if (Number(req.headers['content-length'] ?? 0) > 0) return Promise.reject(notEmpty());
  if (req.headers['transfer-encoding'] === undefined) return Promise.resolve();
  // Chunked: only reading tells whether it is empty.
  return new Promise((resolve, reject) => {
    // Not `for await`: leaving that loop early destroys the request. This keeps the stream
    // flowing, so the rest is read and dropped.
    req.once('data', () => reject(notEmpty()));
    finished(req, (error) => {
      if (error) reject(invalidField('body', 'was not received completely'));
      else resolve();
    });
  });
}

/** `body[name]`, or `undefined` when the body isn't a JSON object. */
function field(body: unknown, name: string): unknown {
  return isObject(body) ? body[name] : undefined;
}

/** A required string field of a JSON body. */
export function stringField(body: unknown, name: string): string {
  const value = field(body, name);
  if (typeof value !== 'string') throw invalidField(name, 'must be a string');
  return value;
}

/** An optional string field of a JSON body. */
export function optionalStringField(body: unknown, name: string): string | undefined {
  const value = field(body, name);
  if (value !== undefined && typeof value !== 'string')
    throw invalidField(name, 'must be a string');
  return value;
}

/** A required number field of a JSON body. Ranges are checked by the use case. */
export function numberField(body: unknown, name: string): number {
  const value = field(body, name);
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw invalidField(name, 'must be a number');
  }
  return value;
}

/** An optional number field of a JSON body. */
export function optionalNumberField(body: unknown, name: string): number | undefined {
  return field(body, name) === undefined ? undefined : numberField(body, name);
}

/** An optional field of a JSON body that is a JSON object. */
export function optionalObjectField(body: unknown, name: string): object | undefined {
  const value = field(body, name);
  if (value === undefined) return undefined;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw invalidField(name, 'must be an object');
  }
  return value;
}

/** A required field that is a string or an array of strings. */
export function keysField(body: unknown, name: string): string | string[] {
  const value = field(body, name);
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
    return value;
  }
  throw invalidField(name, 'must be a string or an array of strings');
}

/** An optional string field of a JSON body that may also be `null`. */
export function nullableStringField(body: unknown, name: string): string | null | undefined {
  const value = field(body, name);
  if (value !== undefined && value !== null && typeof value !== 'string') {
    throw invalidField(name, 'must be a string or null');
  }
  return value;
}

/** The `X-SR-Speech-Client` header (`CLIENT_HEADER`), `null` if missing or empty. */
export function clientHeader(req: http.IncomingMessage): string | null {
  const raw = req.headers[CLIENT_HEADER];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === undefined || value.trim() === '' ? null : value;
}

/** `Last-Event-ID` of an SSE reconnect, `null` on a first connect. */
export function lastEventId(req: http.IncomingMessage): number | null {
  const raw = req.headers['last-event-id'];
  if (raw === undefined || raw === '') return null;
  const value = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(value)) throw invalidField('Last-Event-ID', 'must be a seq');
  return value;
}
