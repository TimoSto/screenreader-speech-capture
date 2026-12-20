// What API v1 may no longer change in its answers (docs/usage/http-api.md#versioning). Bridge and
// client are released separately, so a client meets newer and older bridges.
//
// - An enum of an answer never gets another value: released clients refuse the answer.
// - A field an answer already has stays required, and a field added to it is `v.optional` in its
//   schema, with a default in the client: an older bridge doesn't send it. Only the schema of a
//   new endpoint may require its fields; record them below.
//
// If this test fails, change the schema, not the tables: they only grow with new schemas.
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
  'McpConfigPatch',
]);

/** Error codes may grow: clients take any code (`AnyErrorBodySchema`). */
const OPEN_ENUMS = new Set(['ErrorCode']);

const FROZEN_ENUMS = {
  'SpeechEntry.kind': ['speech', 'marker'],
  'SpeechEntry.source': ['tcp', 'api'],
  'SpeechEntry.level': ['info', 'error'],
  'InputCapture.status': ['silent', 'no-speech', 'timeout'],
  'Status.bridge.state': ['starting', 'ready', 'stopping'],
  'Config.log.level': ['error', 'warn', 'info', 'debug'],
  'ServiceStatus.state': ['stopped', 'starting', 'running', 'crashed', 'failed'],
  'WaitResult(0).matched': [true],
  'WaitResult(1).matched': [false],
};

const SESSION = [
  'client',
  'endedAt',
  'entries',
  'firstSeq',
  'id',
  'lastSeq',
  'name',
  'run',
  'startSeq',
  'startedAt',
];
const AVAILABILITY = ['available', 'backend', 'reason'];

const FROZEN_REQUIRED = {
  SpeechEntry: ['connectionId', 'kind', 'receivedAt', 'seq', 'source', 'text', 'voice'],
  SpeechList: ['entries', 'hasMore', 'truncated'],
  LatestMarker: ['marker'],
  PositionEvent: [],
  ClearEvent: [],
  InputResult: [],
  InputCapture: ['entries', 'omitted', 'startSeq', 'status', 'truncated'],
  ForegroundWindow: ['pid', 'title'],
  FocusedWindow: ['pid', 'title'],
  WrongWindowDetails: ['expectedTarget', 'sentChords', 'totalChords'],
  Session: SESSION,
  StartSessionResponse: [...SESSION, 'replaced'].sort(),
  EndSessionResponse: ['ended'],
  SessionList: ['currentId', 'outsideEntries', 'sessions'],
  Status: ['bridge', 'buffer', 'input', 'mcp', 'playwright', 'session', 'tcp'],
  'Status.bridge': ['apiVersion', 'startedAt', 'state', 'version'],
  'Status.tcp': ['connections', 'encoding', 'host', 'lastSpeechAt', 'listening', 'port'],
  'Status.tcp.connections[]': ['connectedAt', 'id', 'voice'],
  'Status.buffer': ['firstSeq', 'lastSeq', 'maxEntries', 'size'],
  'Status.session': ['count', 'current'],
  'Status.input': ['focus', 'native'],
  'Status.input.native': AVAILABILITY,
  'Status.input.focus': AVAILABILITY,
  Config: ['buffer', 'http', 'log', 'mcp', 'playwright', 'tcp'],
  'Config.tcp': ['encoding', 'host', 'maxLineBytes', 'port'],
  'Config.http': ['allowedHosts', 'host', 'port'],
  'Config.buffer': ['maxEntries'],
  'Config.log': ['consoleSpeech', 'file', 'level'],
  ConfigOverrides: ['overrides'],
  InputAvailability: AVAILABILITY,
  ServiceStatus: ['exitCode', 'lastError', 'port', 'restarts', 'state', 'version'],
  ServiceConfig: ['enabled', 'port', 'version'],
  McpConfig: ['enabled', 'port'],
  ErrorBody: ['error'],
  'ErrorBody.error': ['code', 'message'],
  'WaitResult(0)': ['entry', 'matched'],
  'WaitResult(1)': ['entries', 'matched', 'omitted'],
};

/** The parts of a JSON Schema the walk looks at. */
interface Node {
  $ref?: string;
  enum?: unknown[];
  const?: unknown;
  required?: string[];
  properties?: Record<string, Node>;
  items?: Node;
  additionalProperties?: Node | boolean;
  anyOf?: Node[];
  oneOf?: Node[];
}

/** The enums and required fields of the answer schemas, by their path. */
function answers() {
  const enums: Record<string, unknown[]> = {};
  const required: Record<string, string[]> = {};
  const walk = (node: Node, path: string): void => {
    // A referenced schema is walked under its own name.
    if (node.$ref !== undefined) return;
    const values = node.enum ?? ('const' in node ? [node.const] : undefined);
    if (values !== undefined) enums[path] = values;
    if (node.required !== undefined) required[path] = [...node.required].sort();
    for (const [name, inner] of Object.entries(node.properties ?? {})) {
      walk(inner, `${path}.${name}`);
    }
    if (node.items) walk(node.items, `${path}[]`);
    if (typeof node.additionalProperties === 'object') walk(node.additionalProperties, `${path}.*`);
    for (const inner of node.anyOf ?? []) walk(inner, path);
    node.oneOf?.forEach((inner, i) => walk(inner, `${path}(${i})`));
  };
  for (const [name, schema] of Object.entries(componentSchemas())) {
    if (!REQUESTS.has(name) && !OPEN_ENUMS.has(name)) walk(schema as Node, name);
  }
  return { enums, required };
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
  it('have no new or missing enum values', () => {
    expect(answers().enums).toEqual(FROZEN_ENUMS);
  });

  it('require the same fields as before', () => {
    expect(answers().required).toEqual(FROZEN_REQUIRED);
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
