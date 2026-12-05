import type http from 'node:http';
import { finished } from 'node:stream';
import { CLIENT_HEADER, type DtoOf, type DtoSchema } from '@screenreader-speech-capture/shared';
import { invalidField } from '../../../domain/errors.js';
import type { SessionFilter } from '../../../domain/session.js';
import { BodyRefusedError } from './errors.js';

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
  if (type !== 'application/json') {
    throw new BodyRefusedError(
      'UNSUPPORTED_MEDIA_TYPE',
      'content-type',
      'must be application/json',
    );
  }
}

const tooLarge = () =>
  new BodyRefusedError('PAYLOAD_TOO_LARGE', 'body', `must be at most ${MAX_BODY_BYTES} bytes`);

async function readJson(req: http.IncomingMessage): Promise<unknown> {
  // Checked before reading, so the client gets the 413 instead of a reset connection. A chunked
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

/** The parts of a field's valibot schema that the checks below read. */
interface FieldSchema {
  readonly type: string;
  /** The inner schema of `optional` and `nullable`. */
  readonly wrapped?: FieldSchema;
  /** The fields of an object schema. */
  readonly entries?: Readonly<Record<string, FieldSchema>>;
  /** The values of a `picklist`, or the schemas of a `union`. */
  readonly options?: readonly unknown[];
  /** The item schema of an `array`. */
  readonly item?: FieldSchema;
}

/**
 * The fields a JSON body may have and their types: the `entries` of its valibot request schema in
 * the API contract, so there is no second list. A nested object is checked the same way. Arrays
 * and unions of objects aren't looked into: no request has one.
 */
export interface BodySchema {
  readonly entries: Readonly<Record<string, FieldSchema>>;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The object schema of a field, behind `optional` or `nullable`; `undefined` for other types. */
function nestedSchema(entry: FieldSchema): BodySchema | undefined {
  if (entry.entries) return { entries: entry.entries };
  return entry.wrapped && nestedSchema(entry.wrapped);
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

/** Whether `value` has the schema's type. An object's fields are not looked at. */
function hasType(value: unknown, schema: FieldSchema): boolean {
  switch (schema.type) {
    case 'string':
      return typeof value === 'string';
    case 'number':
      // `1e999` in JSON is `Infinity`.
      return Number.isFinite(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'picklist':
      return schema.options!.includes(value);
    case 'array':
      return Array.isArray(value) && value.every((item) => hasType(item, schema.item!));
    case 'union':
      return (schema.options as FieldSchema[]).some((option) => hasType(value, option));
    case 'strict_object':
      return isObject(value);
    case 'optional':
      return value === undefined || hasType(value, schema.wrapped!);
    case 'nullable':
      return value === null || hasType(value, schema.wrapped!);
    default:
      throw new Error(`request schema type ${schema.type} is not supported`);
  }
}

/** What the error says `value` must be, for a schema `hasType` supports. */
function typeName(schema: FieldSchema, value: unknown): string {
  switch (schema.type) {
    case 'optional':
      return typeName(schema.wrapped!, value);
    case 'nullable':
      return `${typeName(schema.wrapped!, value)} or null`;
    case 'union':
      return (schema.options as FieldSchema[])
        .map((option) => typeName(option, value))
        .join(' or ');
    case 'array':
      return `an array of ${schema.item!.type}s`;
    case 'strict_object':
      return 'an object';
    case 'picklist': {
      if (typeof value !== 'string') return 'a string';
      const names = schema.options!.map(String);
      return `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`;
    }
    default:
      return `a ${schema.type}`;
  }
}

/** Rejects the first field, in the schema's order, that doesn't have its type. */
function checkTypes(body: Record<string, unknown>, schema: BodySchema, path = ''): void {
  for (const [name, entry] of Object.entries(schema.entries)) {
    const value = body[name];
    if (!hasType(value, entry)) {
      throw invalidField(`${path}${name}`, `must be ${typeName(entry, value)}`);
    }
    const nested = nestedSchema(entry);
    if (nested && isObject(value)) checkTypes(value, nested, `${path}${name}.`);
  }
}

/**
 * The body with its fields' types checked against `schema`. Only the types: ranges, lengths and
 * formats are use-case rules, applied by the application.
 */
export function typedBody<S extends DtoSchema & BodySchema>(schema: S, body: unknown): DtoOf<S> {
  if (!isObject(body)) throw invalidField('body', 'must be a JSON object');
  checkTypes(body, schema);
  return body;
}

/**
 * The JSON body of a POST/PUT: checks the content type, reads it, and rejects anything but an
 * object with fields of `schema`. The fields' types are checked by the route (`typedBody`), those
 * of `PUT /config` by the domain.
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
