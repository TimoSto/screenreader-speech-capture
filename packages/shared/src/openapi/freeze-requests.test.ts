// What API v1 must go on accepting in its requests (docs/usage/compatibility.md): clients and
// bridges are released separately, so a newer bridge gets the requests of every released client.
//
// If this test fails, look at the direction of the change:
//
// - Narrower breaks released clients, so change the code, not the table: a parameter, field, enum
//   value or key name that is gone or renamed, a smaller range, a stricter pattern, `, optional`
//   that is gone, a new line without it, or another default.
// - Wider is fine, with a new minor `API_VERSION`: change the line, or add one that ends in
//   `, optional`. Only a new endpoint may require something.
//
// One exception is announced: `playwright.version` may refuse versions below 1.62.0
// (docs/usage/playwright-server.md#version).
//
// What the numbers mean (units, what `since` counts) can't be pinned here. That the bridge enforces
// no less is checked in `packages/bridge/test/request-limits.test.ts`.
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import * as contract from '../index.js';
import { isSupportedEncoding } from '../rules/config-rules.js';
import { KEY_ALIASES, parseKeyChord } from '../rules/key-chord.js';
import { API_LIMITS } from '../rules/limits.js';
import { componentSchemas } from './generate.js';
import { schemaLines } from './schema-lines.js';
import { PARAMETERS, PATHS } from './spec.js';

/** Every parameter and body of every endpoint. */
const FROZEN_ENDPOINTS: Record<string, string> = {
  'GET /speech': 'no body',
  'GET /speech query:since': 'integer minimum=0 default=0, optional',
  'GET /speech query:limit': 'integer minimum=1 maximum=10000 default=1000, optional',
  'GET /speech query:session': 'oneOf, optional',
  'GET /speech query:session(0)': 'integer minimum=1',
  'GET /speech query:session(1)': 'string enum=["current","active","none"]',
  'DELETE /speech': 'no body',
  'DELETE /speech query:session': 'oneOf, optional',
  'DELETE /speech query:session(0)': 'integer minimum=1',
  'DELETE /speech query:session(1)': 'string enum=["current","active","none"]',
  'GET /speech/wait': 'no body',
  'GET /speech/wait query:contains': 'string minLength=1, optional',
  'GET /speech/wait query:regex': 'string minLength=1 maxLength=500, optional',
  'GET /speech/wait query:normalize': 'string enum=["1","true","0","false"], optional',
  'GET /speech/wait query:since': 'integer minimum=0 default=0, optional',
  'GET /speech/wait query:timeoutMs': 'integer minimum=0 maximum=300000 default=5000, optional',
  'GET /speech/wait query:session': 'oneOf, optional',
  'GET /speech/wait query:session(0)': 'integer minimum=1',
  'GET /speech/wait query:session(1)': 'string enum=["current","active","none"]',
  'GET /speech/stream': 'no body',
  'GET /speech/stream query:session': 'oneOf, optional',
  'GET /speech/stream query:session(0)': 'integer minimum=1',
  'GET /speech/stream query:session(1)': 'string enum=["current","active","none"]',
  'GET /speech/stream header:Last-Event-ID': 'integer minimum=0, optional',
  'POST /markers': 'application/json MarkerRequest',
  'GET /markers/latest': 'no body',
  'GET /markers/latest query:label': 'string minLength=1 maxLength=1000',
  'GET /markers/latest query:session': 'oneOf, optional',
  'GET /markers/latest query:session(0)': 'integer minimum=1',
  'GET /markers/latest query:session(1)': 'string enum=["current","active","none"]',
  'POST /input/click': 'application/json ClickRequest',
  'POST /input/keys': 'application/json KeysRequest',
  'POST /input/focus': 'application/json FocusRequest',
  'DELETE /sessions': 'no body',
  'DELETE /sessions query:session': 'integer minimum=1',
  'GET /sessions': 'no body',
  'POST /sessions': 'application/json StartSessionRequest',
  'POST /sessions header:X-SR-Speech-Client': 'string maxLength=1000, optional',
  'POST /sessions/end': 'no body',
  'POST /sessions/end query:session': 'integer minimum=1, optional',
  'POST /sessions/end header:X-SR-Speech-Client': 'string maxLength=1000, optional',
  'GET /status': 'no body',
  'GET /config/overrides': 'no body',
  'GET /config': 'no body',
  'GET /config query:view': 'string enum=["active","saved"] default="active", optional',
  'PUT /config': 'application/json ConfigPatch',
};

/** Every field of every request body, by its path. */
const FROZEN_BODIES: Record<string, string> = {
  MarkerRequest: 'object additionalProperties=false',
  'MarkerRequest.label': 'string',
  'MarkerRequest.level': 'string enum=["info","error"], optional',
  ClickRequest: 'object additionalProperties=false',
  'ClickRequest.x': 'integer minimum=-100000 maximum=100000',
  'ClickRequest.y': 'integer minimum=-100000 maximum=100000',
  'ClickRequest.button': 'string enum=["left","right","middle"], optional',
  'ClickRequest.mark': 'boolean, optional',
  'ClickRequest.capture': '-> CaptureOptions, optional',
  CaptureOptions: 'object additionalProperties=false',
  'CaptureOptions.quietForMs': 'integer minimum=1 maximum=60000, optional',
  'CaptureOptions.firstWithinMs': 'integer minimum=0 maximum=300000, optional',
  'CaptureOptions.timeoutMs': 'integer minimum=0 maximum=300000, optional',
  'CaptureOptions.settleMs': 'integer minimum=0 maximum=60000, optional',
  KeysRequest: 'object additionalProperties=false',
  'KeysRequest.keys': 'string minLength=1 | array minItems=1 maxItems=100',
  'KeysRequest.keys[]': 'string minLength=1',
  'KeysRequest.delayMs': 'integer minimum=0 maximum=10000, optional',
  'KeysRequest.expectedTarget': 'string enum=["playwright"], optional',
  'KeysRequest.mark': 'boolean, optional',
  'KeysRequest.capture': '-> CaptureOptions, optional',
  FocusRequest: 'object additionalProperties=false',
  'FocusRequest.target': 'string enum=["playwright"]',
  'FocusRequest.title': 'string minLength=1 maxLength=200, optional',
  StartSessionRequest: 'object additionalProperties=false',
  'StartSessionRequest.name': 'string',
  'StartSessionRequest.run': 'string | null, optional',
  'StartSessionRequest.replace': 'boolean, optional',
  ConfigPatch: 'object additionalProperties=false',
  'ConfigPatch.tcp': 'object additionalProperties=false, optional',
  'ConfigPatch.tcp.host': 'string pattern="\\\\S", optional',
  'ConfigPatch.tcp.port': 'integer minimum=0 maximum=65535, optional',
  'ConfigPatch.tcp.encoding': 'string, optional',
  'ConfigPatch.tcp.maxLineBytes': 'integer minimum=1024 maximum=16777216, optional',
  'ConfigPatch.http': 'object additionalProperties=false, optional',
  'ConfigPatch.http.host': 'string pattern="\\\\S", optional',
  'ConfigPatch.http.port': 'integer minimum=0 maximum=65535, optional',
  'ConfigPatch.http.allowedHosts': '-> AllowedHosts, optional',
  'ConfigPatch.playwright': '-> ServiceConfigPatch, optional',
  'ConfigPatch.buffer': 'object additionalProperties=false, optional',
  'ConfigPatch.buffer.maxEntries': 'integer minimum=1 maximum=1000000, optional',
  'ConfigPatch.log': 'object additionalProperties=false, optional',
  'ConfigPatch.log.level': 'string enum=["error","warn","info","debug"], optional',
  'ConfigPatch.log.file': 'string pattern="\\\\S" | null, optional',
  'ConfigPatch.log.consoleSpeech': 'boolean, optional',
  AllowedHosts: 'array',
  'AllowedHosts[]': 'string pattern="^(\\\\*|[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?)$"',
  ServiceConfigPatch: 'object additionalProperties=false',
  'ServiceConfigPatch.enabled': 'boolean, optional',
  'ServiceConfigPatch.port': 'integer minimum=1 maximum=65535, optional',
  'ServiceConfigPatch.version':
    'string pattern="^\\\\d+\\\\.\\\\d+\\\\.\\\\d+(-[0-9A-Za-z.-]+)?$" | null, optional',
};

/** What a field left out means. The schemas say it only in prose. */
const FROZEN_DEFAULTS = {
  delayMs: 50,
  quietForMs: 500,
  firstWithinMs: 2000,
  timeoutMs: 10_000,
  settleMs: 0,
};

/** Every key name and alias of `POST /input/keys` that isn't a single letter or digit. */
const FROZEN_KEYS =
  'control shift alt win insert capslock ' +
  'enter tab escape space backspace delete up down left right home end pageup pagedown ' +
  'f1 f2 f3 f4 f5 f6 f7 f8 f9 f10 f11 f12 ' +
  'numpad0 numpad1 numpad2 numpad3 numpad4 numpad5 numpad6 numpad7 numpad8 numpad9 ' +
  'numpadplus numpadminus numpadmultiply numpaddivide numpaddecimal numpadenter';

const FROZEN_ALIASES = {
  ctrl: 'control',
  windows: 'win',
  meta: 'win',
  esc: 'escape',
  return: 'enter',
  del: 'delete',
  ins: 'insert',
  pgup: 'pageup',
  pgdn: 'pagedown',
  numpaddelete: 'numpaddecimal',
};

interface Parameter {
  $ref?: string;
  name: string;
  in: string;
  required?: boolean;
  schema: { default?: unknown };
}

interface Operation {
  parameters?: Parameter[];
  requestBody?: {
    required?: boolean;
    content: Record<string, { schema: { $ref: string } }>;
  };
}

const refName = (ref: string) => ref.slice(ref.lastIndexOf('/') + 1);

const operations = Object.entries(
  PATHS as unknown as Record<string, Record<string, Operation>>,
).flatMap(([path, methods]) =>
  Object.entries(methods).map(
    ([method, operation]) => [`${method.toUpperCase()} ${path}`, operation] as const,
  ),
);

/** A line per endpoint, with its body, and per parameter. */
function endpoints(): Record<string, string> {
  const lines: Record<string, string> = {};
  for (const [route, { parameters = [], requestBody }] of operations) {
    const bodies = Object.entries(requestBody?.content ?? {}).map(
      ([type, { schema }]) => `${type} ${refName(schema.$ref)}`,
    );
    const optionalBody = requestBody && !requestBody.required ? ', optional' : '';
    lines[route] = (bodies.join(' | ') || 'no body') + optionalBody;
    for (const listed of parameters) {
      const parameter = listed.$ref
        ? (PARAMETERS as unknown as Record<string, Parameter>)[refName(listed.$ref)]!
        : listed;
      const name = `${route} ${parameter.in}:${parameter.name}`;
      const fallback = parameter.schema.default;
      Object.assign(lines, schemaLines(name, parameter.schema));
      if (fallback !== undefined) lines[name] += ` default=${JSON.stringify(fallback)}`;
      if (!parameter.required) lines[name] += ', optional';
    }
  }
  return lines;
}

/** A line per field of the bodies and of the schemas they refer to. */
function bodies(): Record<string, string> {
  const schemas = componentSchemas();
  const lines: Record<string, string> = {};
  const add = (name: string): void => {
    if (name in lines) return;
    Object.assign(lines, schemaLines(name, schemas[name]));
    for (const [, ref] of JSON.stringify(schemas[name]).matchAll(
      /"#\/components\/schemas\/(\w+)"/g,
    )) {
      add(ref!);
    }
  };
  for (const [, { requestBody }] of operations) {
    for (const { schema } of Object.values(requestBody?.content ?? {})) add(refName(schema.$ref));
  }
  return lines;
}

describe('the requests API v1 accepts', () => {
  it('keep every endpoint and parameter', () => {
    expect(endpoints()).toEqual(FROZEN_ENDPOINTS);
  });

  it('keep the type, limits and presence of every body field', () => {
    expect(bodies()).toEqual(FROZEN_BODIES);
  });

  it('keep what a field left out means', () => {
    const { input, capture } = API_LIMITS;
    expect({
      delayMs: input.delayMs.default,
      quietForMs: capture.quietForMs.default,
      firstWithinMs: capture.firstWithinMs.default,
      timeoutMs: capture.timeoutMs.default,
      settleMs: capture.settleMs.default,
    }).toEqual(FROZEN_DEFAULTS);
  });

  // The table leaves out `v.check` (`ignoreActions` in `generate.ts`): labels and encodings.
  it('keep the length of labels', () => {
    const label = ` ${'x'.repeat(1000)} `;
    expect(v.is(contract.MarkerRequestSchema, { label })).toBe(true);
    expect(v.is(contract.StartSessionRequestSchema, { name: label, run: label })).toBe(true);
  });

  it.each(['windows-1252', 'windows-1250', 'windows-1251', 'shift_jis', 'gbk', 'utf-8'])(
    'keep the encoding %s',
    (encoding) => {
      expect(isSupportedEncoding(encoding)).toBe(true);
      expect(v.is(contract.ConfigPatchSchema, { tcp: { encoding } })).toBe(true);
    },
  );

  it('keep every key name', () => {
    const names = [...FROZEN_KEYS.split(' '), ...'abcdefghijklmnopqrstuvwxyz0123456789'];
    expect(names.filter((name) => !parseKeyChord(name).ok)).toEqual([]);
    expect(KEY_ALIASES).toMatchObject(FROZEN_ALIASES);
    const held = ['control', 'shift', 'alt', 'win', 'insert', 'capslock'];
    expect(held.filter((name) => !parseKeyChord(`${name}+t`).ok)).toEqual([]);
  });
});
