import { describe, expect, it } from 'vitest';
import {
  parseConfigKey,
  parseStoredSettings,
  storedValue,
  unknownClientConfigKeys,
} from './client-config.js';
import { ClientConfigError } from './errors.js';

const FILE = '/cfg/client.json';

describe('parseStoredSettings', () => {
  it('accepts any object, without checking its values', () => {
    const raw = { url: 'nope', output: 5, other: true };
    expect(parseStoredSettings(raw, FILE)).toEqual(raw);
    expect(unknownClientConfigKeys(raw)).toEqual(['other']);
  });

  it.each([
    ['an array', []],
    ['null', null],
    ['a string', 'x'],
  ])('rejects %s and names the origin', (_name, raw) => {
    expect(() => parseStoredSettings(raw, FILE)).toThrow(
      new ClientConfigError(`The client config file ${FILE} must contain a JSON object`),
    );
  });
});

describe('storedValue', () => {
  it('normalises the value and ignores the other settings', () => {
    expect(storedValue({ url: 'http://vm:1/', output: 'yaml' }, 'url', FILE)).toBe('http://vm:1');
    expect(storedValue({ url: 'nope', output: 'JSON' }, 'output', FILE)).toBe('json');
    expect(storedValue({}, 'url', FILE)).toBeUndefined();
  });

  it.each([
    ['url', 5, 'must be a string'],
    ['url', null, 'must be a string'],
    ['url', '', 'is not a valid URL'],
    ['url', 'vm:5151', 'must start with http'],
    ['output', true, 'must be a string'],
    ['output', '', 'must be text or json'],
    ['output', 'xml', 'must be text or json'],
  ] as const)('rejects %s %j and names the key and the origin', (key, value, message) => {
    const read = () => storedValue({ [key]: value }, key, FILE);
    expect(read).toThrow(ClientConfigError);
    expect(read).toThrow(message);
    expect(read).toThrow(`"${key}" in`);
    expect(read).toThrow(FILE);
  });
});

describe('parseConfigKey', () => {
  it('accepts known keys and rejects others', () => {
    expect(parseConfigKey('url')).toBe('url');
    expect(parseConfigKey('output')).toBe('output');
    expect(() => parseConfigKey('colour')).toThrow(ClientConfigError);
    expect(() => parseConfigKey('toString')).toThrow(ClientConfigError);
  });
});
