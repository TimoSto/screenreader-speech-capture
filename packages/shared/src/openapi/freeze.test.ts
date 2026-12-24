// What API v1 may no longer change in its answers (docs/usage/http-api.md#versioning). Bridge and
// client are released separately, so a client meets newer and older bridges, and each checks what
// the other sends.
//
// - A field of an answer keeps its type, enum values and limits. Wider, and released clients refuse
//   a newer bridge's answer; narrower, and new clients refuse an older bridge's.
// - A field an answer already has stays required, and a field added to it is `v.optional` in its
//   schema, with a default in the client: an older bridge doesn't send it. Only the schema of a
//   new endpoint may require its fields.
//
// If this test fails, change the schema, not the table: it only grows with new lines. A new line
// under a schema that is already there ends in `, optional`, and `WaitResult` gets no new variant.
import { toJsonSchema } from '@valibot/to-json-schema';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import * as contract from '../index.js';
import { API_SCHEMAS } from '../schemas.js';
import { componentSchemas } from './generate.js';
import { PATHS, RESPONSES } from './spec.js';

/** What clients send. Every other schema counts as an answer. */
const REQUESTS = new Set([
  'MarkerRequest',
  'ClickRequest',
  'KeysRequest',
  'CaptureOptions',
  'FocusRequest',
  'StartSessionRequest',
  'ConfigPatch',
  'ServiceConfigPatch',
]);

/** Error codes may grow: clients take any code (`AnyErrorBodySchema`). */
const OPEN_ENUMS = new Set(['ErrorCode']);

/**
 * The answers of the bridge's settings. Their limits may change: the client doesn't read them, and
 * the UI ships with the bridge. Their types and enums are frozen like any other.
 */
const SETTINGS = new Set(['Config', 'ServiceConfig', 'AllowedHosts']);

const LIMITS = new Set([
  'minimum',
  'maximum',
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
  'pattern',
]);

/** Keywords that check nothing. */
const PROSE = new Set(['$schema', 'description', 'examples', 'title', 'default']);

/** Keywords with schemas of their own, which get their own lines. */
const NESTED = new Set(['properties', 'required', 'items', 'anyOf', 'oneOf']);

/** valibot's pattern of `isoTimestamp` (`schema-helpers.ts`). */
const TIMESTAMP =
  '/^\\d{4}-(?:0[1-9]|1[0-2])-(?:[12]\\d|0[1-9]|3[01])[T ](?:0\\d|1\\d|2[0-3])(?::[0-5]\\d){2}(?:\\.\\d{1,9})?(?:Z| ?[+-](?:0\\d|1\\d|2[0-3])(?::?[0-5]\\d)?)$/u';

/** Every field of every answer, by its path. */
const FROZEN: Record<string, string> = {
  SpeechEntry: 'object',
  'SpeechEntry.seq': 'integer minimum=1',
  'SpeechEntry.kind': 'string enum=["speech","marker"]',
  'SpeechEntry.text': 'string',
  'SpeechEntry.receivedAt': 'string format="date-time"',
  'SpeechEntry.source': 'string enum=["tcp","api"]',
  'SpeechEntry.voice': 'string | null',
  'SpeechEntry.connectionId': 'integer minimum=1 | null',
  'SpeechEntry.sessionId': 'integer minimum=1 | null, optional',
  'SpeechEntry.level': 'string enum=["info","error"], optional',
  SpeechList: 'object',
  'SpeechList.entries': 'array',
  'SpeechList.entries[]': '-> SpeechEntry',
  'SpeechList.truncated': 'boolean',
  'SpeechList.hasMore': 'boolean',
  PositionEvent: 'object',
  ClearEvent: 'object',
  'ClearEvent.sessionId': 'integer minimum=1 | null, optional',
  LatestMarker: 'object',
  'LatestMarker.marker': '-> SpeechEntry | null',
  InputResult: 'object',
  'InputResult.window': '-> ForegroundWindow | null, optional',
  InputCapture: 'object',
  'InputCapture.status': 'string enum=["silent","no-speech","timeout"]',
  'InputCapture.startSeq': 'integer minimum=0',
  'InputCapture.entries': 'array',
  'InputCapture.entries[]': '-> SpeechEntry',
  'InputCapture.omitted': 'integer minimum=0',
  'InputCapture.truncated': 'boolean',
  'InputCapture.window': '-> ForegroundWindow | null, optional',
  ForegroundWindow: 'object',
  'ForegroundWindow.title': 'string',
  'ForegroundWindow.pid': 'integer minimum=1',
  FocusedWindow: 'object',
  'FocusedWindow.title': 'string',
  'FocusedWindow.pid': 'integer minimum=1',
  WrongWindowDetails: 'object',
  'WrongWindowDetails.expectedTarget': 'string',
  'WrongWindowDetails.sentChords': 'integer minimum=0',
  'WrongWindowDetails.totalChords': 'integer minimum=1',
  'WrongWindowDetails.window': '-> ForegroundWindow | null, optional',
  Session: 'object',
  'Session.id': 'integer minimum=1',
  'Session.name': 'string',
  'Session.run': 'string | null',
  'Session.client': 'string | null',
  'Session.startedAt': 'string format="date-time"',
  'Session.endedAt': 'string format="date-time" | null',
  'Session.startSeq': 'integer minimum=0',
  'Session.firstSeq': 'integer minimum=1 | null',
  'Session.lastSeq': 'integer minimum=1 | null',
  'Session.entries': 'integer minimum=0',
  'Session.errorMarkers': 'integer minimum=0, optional',
  StartSessionResponse: 'object',
  'StartSessionResponse.id': 'integer minimum=1',
  'StartSessionResponse.name': 'string',
  'StartSessionResponse.run': 'string | null',
  'StartSessionResponse.client': 'string | null',
  'StartSessionResponse.startedAt': 'string format="date-time"',
  'StartSessionResponse.endedAt': 'string format="date-time" | null',
  'StartSessionResponse.startSeq': 'integer minimum=0',
  'StartSessionResponse.firstSeq': 'integer minimum=1 | null',
  'StartSessionResponse.lastSeq': 'integer minimum=1 | null',
  'StartSessionResponse.entries': 'integer minimum=0',
  'StartSessionResponse.errorMarkers': 'integer minimum=0, optional',
  'StartSessionResponse.replaced': '-> Session | null',
  EndSessionResponse: 'object',
  'EndSessionResponse.ended': '-> Session | null',
  SessionList: 'object',
  'SessionList.sessions': 'array',
  'SessionList.sessions[]': '-> Session',
  'SessionList.currentId': 'integer minimum=1 | null',
  'SessionList.outsideEntries': 'integer minimum=0',
  Status: 'object',
  'Status.bridge': 'object',
  'Status.bridge.version': 'string',
  'Status.bridge.apiVersion': 'string',
  'Status.bridge.state': 'string enum=["starting","ready","stopping"]',
  'Status.bridge.startedAt': 'string format="date-time"',
  'Status.tcp': 'object',
  'Status.tcp.listening': 'boolean',
  'Status.tcp.host': 'string',
  'Status.tcp.port': 'integer minimum=0',
  'Status.tcp.encoding': 'string',
  'Status.tcp.connections': 'array',
  'Status.tcp.connections[]': 'object',
  'Status.tcp.connections[].id': 'integer minimum=1',
  'Status.tcp.connections[].voice': 'string | null',
  'Status.tcp.connections[].connectedAt': 'string format="date-time"',
  'Status.tcp.lastSpeechAt': 'string format="date-time" | null',
  'Status.buffer': 'object',
  'Status.buffer.size': 'integer minimum=0',
  'Status.buffer.maxEntries': 'integer minimum=1',
  'Status.buffer.firstSeq': 'integer minimum=1 | null',
  'Status.buffer.lastSeq': 'integer minimum=1 | null',
  'Status.playwright': '-> ServiceStatus',
  'Status.session': 'object',
  'Status.session.current': '-> Session | null',
  'Status.session.count': 'integer minimum=0',
  'Status.input': 'object',
  'Status.input.native': 'object',
  'Status.input.native.available': 'boolean',
  'Status.input.native.backend': 'string | null',
  'Status.input.native.reason': 'string | null',
  'Status.input.focus': 'object',
  'Status.input.focus.available': 'boolean',
  'Status.input.focus.backend': 'string | null',
  'Status.input.focus.reason': 'string | null',
  Config: 'object',
  'Config.tcp': 'object',
  'Config.tcp.host': 'string',
  'Config.tcp.port': 'integer',
  'Config.tcp.encoding': 'string',
  'Config.tcp.maxLineBytes': 'integer',
  'Config.http': 'object',
  'Config.http.host': 'string',
  'Config.http.port': 'integer',
  'Config.http.allowedHosts': '-> AllowedHosts',
  'Config.playwright': '-> ServiceConfig',
  'Config.buffer': 'object',
  'Config.buffer.maxEntries': 'integer',
  'Config.log': 'object',
  'Config.log.level': 'string enum=["error","warn","info","debug"]',
  'Config.log.file': 'string | null',
  'Config.log.consoleSpeech': 'boolean',
  ConfigOverrides: 'object',
  'ConfigOverrides.overrides': 'object propertyNames={"type":"string"}',
  'ConfigOverrides.overrides.*': 'string',
  InputAvailability: 'object',
  'InputAvailability.available': 'boolean',
  'InputAvailability.backend': 'string | null',
  'InputAvailability.reason': 'string | null',
  ServiceStatus: 'object',
  'ServiceStatus.state': 'string enum=["stopped","starting","running","crashed","failed"]',
  'ServiceStatus.version': 'string',
  'ServiceStatus.port': 'integer minimum=0',
  'ServiceStatus.restarts': 'integer minimum=0',
  'ServiceStatus.exitCode': 'integer | null',
  'ServiceStatus.lastError': 'string | null',
  ServiceConfig: 'object',
  'ServiceConfig.enabled': 'boolean',
  'ServiceConfig.port': 'integer',
  'ServiceConfig.version': 'string | null',
  AllowedHosts: 'array',
  'AllowedHosts[]': 'string',
  ErrorBody: 'object',
  'ErrorBody.error': 'object',
  'ErrorBody.error.code': '-> ErrorCode',
  'ErrorBody.error.message': 'string',
  'ErrorBody.error.details': 'object propertyNames={"type":"string"}, optional',
  'ErrorBody.error.details.*': 'anything',
  WaitResult: 'oneOf',
  'WaitResult(0)': 'object',
  'WaitResult(0).matched': 'const=true',
  'WaitResult(0).entry': '-> SpeechEntry',
  'WaitResult(1)': 'object',
  'WaitResult(1).matched': 'const=false',
  'WaitResult(1).entries': 'array',
  'WaitResult(1).entries[]': '-> SpeechEntry',
  'WaitResult(1).omitted': 'integer minimum=0',
  AnyErrorBody: 'object',
  'AnyErrorBody.error': 'object',
  'AnyErrorBody.error.code': 'string',
  'AnyErrorBody.error.message': 'string',
  'AnyErrorBody.error.details': 'object propertyNames={"type":"string"}, optional',
  'AnyErrorBody.error.details.*': 'anything',
};

/** The parts of a JSON Schema the walk looks at. */
interface Node {
  [keyword: string]: unknown;
  $ref?: string;
  type?: string;
  required?: string[];
  properties?: Record<string, Node>;
  items?: Node;
  additionalProperties?: Node | boolean;
  anyOf?: Node[];
  oneOf?: Node[];
}

/** A schema's checks as one line. An unknown keyword shows up rather than being left out. */
function line(node: Node, limits: boolean): string {
  if (node.$ref !== undefined) return `-> ${node.$ref.replace('#/components/schemas/', '')}`;
  if (node.anyOf) return node.anyOf.map((inner) => line(inner, limits)).join(' | ');
  const rest = Object.entries(node)
    .filter(([key]) => key !== 'type' && !PROSE.has(key) && !NESTED.has(key))
    .filter(([key]) => limits || !LIMITS.has(key))
    // A schema for the other keys gets its own line.
    .filter(
      ([key]) => key !== 'additionalProperties' || typeof node.additionalProperties !== 'object',
    )
    .map(([key, value]) => `${key}=${JSON.stringify(value)}`);
  const words = [...(node.type ? [node.type] : []), ...(node.oneOf ? ['oneOf'] : []), ...rest];
  return words.join(' ') || 'anything';
}

/** A line per field of the answer schemas. */
function answers(): Record<string, string> {
  const lines: Record<string, string> = {};
  const schemas = {
    ...componentSchemas(),
    // What the client and the UI read an error with: any code.
    AnyErrorBody: toJsonSchema(contract.AnyErrorBodySchema),
  };
  for (const [name, schema] of Object.entries(schemas)) {
    if (REQUESTS.has(name) || OPEN_ENUMS.has(name)) continue;
    const limits = !SETTINGS.has(name);
    const walk = (node: Node, path: string): void => {
      for (const [field, inner] of Object.entries(node.properties ?? {})) {
        const optional = node.required?.includes(field) ? '' : ', optional';
        lines[`${path}.${field}`] = line(inner, limits) + optional;
        walk(inner, `${path}.${field}`);
      }
      if (node.items) {
        lines[`${path}[]`] = line(node.items, limits);
        walk(node.items, `${path}[]`);
      }
      if (typeof node.additionalProperties === 'object') {
        lines[`${path}.*`] = line(node.additionalProperties, limits);
        walk(node.additionalProperties, `${path}.*`);
      }
      for (const inner of node.anyOf ?? []) walk(inner, path);
      node.oneOf?.forEach((inner, i) => {
        lines[`${path}(${i})`] = line(inner, limits);
        walk(inner, `${path}(${i})`);
      });
    };
    lines[name] = line(schema as Node, limits);
    walk(schema as Node, name);
  }
  return lines;
}

/** Every `key` anywhere in `value`. */
function all(value: unknown, key: string): unknown[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([name, inner]): unknown[] =>
    name === key ? [inner] : all(inner, key),
  );
}

const refNames = (value: unknown) =>
  all(value, '$ref')
    .map(String)
    .filter((ref) => ref.startsWith('#/components/schemas/'))
    .map((ref) => ref.slice('#/components/schemas/'.length));

const responses = [
  ...Object.values(PATHS as Record<string, Record<string, { responses: unknown }>>).flatMap(
    (methods) => Object.values(methods).map((operation) => operation.responses),
  ),
  RESPONSES,
];

describe('the frozen answers of API v1', () => {
  it('keep the type, limits and presence of every field', () => {
    expect(answers()).toEqual(FROZEN);
  });

  // The table leaves out `v.check` (`ignoreActions` in `generate.ts`), so no answer may have one.
  it('have no rule the table cannot show', () => {
    for (const [name, schema] of Object.entries(API_SCHEMAS)) {
      if (REQUESTS.has(name) || SETTINGS.has(name)) continue;
      expect(() => toJsonSchema(schema), name).not.toThrow();
    }
  });

  // JSON Schema only says `date-time`; what valibot takes for one can change with its version.
  it('read a timestamp as before', () => {
    expect(String(v.isoTimestamp().requirement)).toBe(TIMESTAMP);
  });

  it("don't use a request schema, which would escape the checks above", () => {
    const schemas = componentSchemas();
    const reached = new Set<string>();
    const follow = (name: string) => {
      if (reached.has(name)) return;
      reached.add(name);
      refNames(schemas[name]).forEach(follow);
    };
    refNames(responses).forEach(follow);
    expect([...reached].filter((name) => REQUESTS.has(name))).toEqual([]);
  });

  it('declare no enum outside the schemas', () => {
    expect([...all(responses, 'enum'), ...all(responses, 'const')]).toEqual([]);
  });

  it('are all listed in API_SCHEMAS', () => {
    const listed = new Set(Object.values(API_SCHEMAS));
    const unlisted = Object.entries(contract)
      // The error body as a client reads it: any code.
      .filter(([name]) => name.endsWith('Schema') && name !== 'AnyErrorBodySchema')
      .filter(([, schema]) => !listed.has(schema as never))
      .map(([name]) => name);
    expect(unlisted).toEqual([]);
  });
});
