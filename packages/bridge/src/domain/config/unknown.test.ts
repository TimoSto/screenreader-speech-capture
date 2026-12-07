import { describe, expect, it } from 'vitest';
import { splitUnknownSettings, withUnknownSettings } from './unknown.js';

describe('splitUnknownSettings', () => {
  it('keeps a file with only known settings as it is', () => {
    const file = { tcp: { port: 1 }, log: {} };
    expect(splitUnknownSettings(file)).toEqual({ known: file, unknown: {}, names: [] });
  });

  it('splits off unknown sections and unknown settings of known sections', () => {
    expect(
      splitUnknownSettings({
        tcp: { port: 1, keepAlive: true },
        auth: { token: 'x' },
        // No setting of this bridge either: the MCP version is the bundled one.
        mcp: { version: '0.0.85' },
        theme: 'dark',
      }),
    ).toEqual({
      known: { tcp: { port: 1 }, mcp: {} },
      unknown: {
        tcp: { keepAlive: true },
        auth: { token: 'x' },
        mcp: { version: '0.0.85' },
        theme: 'dark',
      },
      names: ['tcp.keepAlive', 'auth', 'mcp.version', 'theme'],
    });
  });

  it('leaves invalid values of known settings for the check', () => {
    const file = { tcp: { port: 'x' }, http: 5 };
    expect(splitUnknownSettings(file)).toEqual({ known: file, unknown: {}, names: [] });
  });

  // Earlier releases took `[]` as an empty section; `PUT /config` refuses it (`validatePatch`).
  it('leaves out a known section that is an empty list', () => {
    expect(splitUnknownSettings({ tcp: [], http: { port: 1 }, log: ['x'] })).toEqual({
      known: { http: { port: 1 }, log: ['x'] },
      unknown: {},
      names: [],
    });
  });

  it.each([undefined, null, 5, 'x', [1]])('passes %j through for the check', (file) => {
    expect(splitUnknownSettings(file)).toEqual({ known: file, unknown: {}, names: [] });
  });

  it.each(['valueOf', 'constructor', 'toString', '__proto__'])(
    'treats %s as unknown, without touching a prototype',
    (key) => {
      const split = splitUnknownSettings(
        JSON.parse(`{"${key}": {"a": 1}, "tcp": {"${key}": 2}}`) as unknown,
      );
      expect(split.names).toEqual([key, `tcp.${key}`]);
      expect(split.known).toEqual({ tcp: {} });
      expect(Object.hasOwn(split.unknown, key)).toBe(true);
      expect(({} as Record<string, unknown>)['a']).toBeUndefined();
    },
  );
});

describe('withUnknownSettings', () => {
  it('puts the unknown settings back, beside the known ones', () => {
    const text =
      '{"tcp":{"port":1,"keepAlive":true},"auth":{"token":"x"},"log":{"colour":false},"x":null}';
    const split = splitUnknownSettings(JSON.parse(text) as unknown);
    const saved = withUnknownSettings({ tcp: { port: 2 }, log: {} }, split.unknown);
    expect(saved).toEqual({
      tcp: { port: 2, keepAlive: true },
      auth: { token: 'x' },
      log: { colour: false },
      x: null,
    });
  });

  it('adds a section the known settings lack', () => {
    expect(withUnknownSettings({}, { tcp: { keepAlive: true } })).toEqual({
      tcp: { keepAlive: true },
    });
  });

  it('keeps a __proto__ key as a setting', () => {
    const split = splitUnknownSettings(JSON.parse('{"__proto__": {"a": 1}}') as unknown);
    expect(JSON.stringify(withUnknownSettings({}, split.unknown))).toBe('{"__proto__":{"a":1}}');
  });
});
