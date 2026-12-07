import { describe, expect, it } from 'vitest';
import { AppError } from '../errors.js';
import { DEFAULT_CONFIG } from './defaults.js';
import { validatePatch } from './validate.js';

/** The error `fn` throws: `invalid`, with its field and message. */
function errorOf(fn: () => unknown): { field: unknown; message: string } {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).kind).toBe('invalid');
    return { field: (error as AppError).details?.field, message: (error as AppError).message };
  }
  throw new Error('expected an error');
}

const fieldOf = (patch: unknown) => errorOf(() => validatePatch(patch)).field;

describe('validatePatch', () => {
  it('keeps the given values and drops undefined ones', () => {
    expect(validatePatch({ tcp: { port: 1, host: undefined }, log: {}, http: undefined })).toEqual({
      tcp: { port: 1 },
    });
    expect(validatePatch(undefined)).toEqual({});
    expect(validatePatch(null)).toEqual({});
  });

  it.each([
    [{ tcp: { port: 70000 } }, 'tcp.port'],
    [{ tcp: { port: -1 } }, 'tcp.port'],
    [{ tcp: { port: 1.5 } }, 'tcp.port'],
    [{ tcp: { port: '1' } }, 'tcp.port'],
    [{ tcp: { port: Infinity } }, 'tcp.port'],
    [{ tcp: { port: null } }, 'tcp.port'],
    [{ tcp: { encoding: 'no-such-encoding' } }, 'tcp.encoding'],
    [{ tcp: { encoding: 'utf-16le' } }, 'tcp.encoding'],
    [{ tcp: { maxLineBytes: 10 } }, 'tcp.maxLineBytes'],
    [{ tcp: { format: 'text-to-socket' } }, 'tcp.format'],
    [{ tcp: { nope: 1 } }, 'tcp.nope'],
    [{ input: { enabled: true } }, 'input'],
    [{ nope: {} }, 'nope'],
    [{ tcp: 4449 }, 'tcp'],
    [{ tcp: [] }, 'tcp'],
    [{ http: { host: '' } }, 'http.host'],
    [{ http: { host: '  ' } }, 'http.host'],
    [{ http: { allowedHosts: ['vm:80'] } }, 'http.allowedHosts.0'],
    [{ http: { allowedHosts: ['vm', 7] } }, 'http.allowedHosts.1'],
    [{ http: { allowedHosts: 'vm' } }, 'http.allowedHosts'],
    [{ log: { level: 'trace' } }, 'log.level'],
    [{ log: { file: ' ' } }, 'log.file'],
    [{ buffer: { maxEntries: 0 } }, 'buffer.maxEntries'],
    [{ playwright: { enabled: 'yes' } }, 'playwright.enabled'],
    [{ playwright: { port: 0 } }, 'playwright.port'],
    [{ mcp: { port: 0 } }, 'mcp.port'],
    [{ mcp: { version: '0.0.85' } }, 'mcp.version'],
  ])('rejects %j (field %s)', (patch, field) => {
    expect(fieldOf(patch)).toBe(field);
  });

  // `settingsOf` takes any `Config`'s values as checked, and `DEFAULT_CONFIG` is the one `Config`
  // not made by `mergeConfig`: it must hold to the rules too.
  it('accepts the defaults', () => {
    expect(validatePatch(DEFAULT_CONFIG)).toEqual(DEFAULT_CONFIG);
  });

  it('rejects anything but an object', () => {
    expect(fieldOf([])).toBe('config');
    expect(fieldOf('tcp')).toBe('config');
  });

  it('names the settings in the order of the rules, then an unknown one', () => {
    expect(fieldOf({ tcp: { colour: 'red', port: -1 } })).toBe('tcp.port');
    expect(fieldOf({ nope: 1, log: { level: 'x' }, tcp: { port: -1 } })).toBe('tcp.port');
  });

  it('says what the setting may hold', () => {
    expect(errorOf(() => validatePatch({ tcp: { port: -1 } })).message).toBe(
      'tcp.port: must be a whole number from 0 to 65535',
    );
    expect(errorOf(() => validatePatch({ log: { level: 'x' } })).message).toBe(
      'log.level: must be error, warn, info or debug',
    );
    expect(errorOf(() => validatePatch({ playwright: { version: 'latest' } })).message).toBe(
      'playwright.version: must be an exact version like 1.65.1, or null',
    );
    expect(errorOf(() => validatePatch({ tcp: { colour: 'red' } })).message).toBe(
      'tcp.colour: unknown field',
    );
  });

  // A config file holds what an earlier release accepted, so narrowing a value stops the bridge
  // from starting with it
  // (docs/implementation/decisions.md#the-config-file-tolerates-unknown-settings). Literal values
  // on purpose: they don't follow `CONFIG_LIMITS`.
  it.each([
    { tcp: { port: 0, maxLineBytes: 1024 }, http: { port: 0 }, buffer: { maxEntries: 1 } },
    {
      tcp: { port: 65_535, maxLineBytes: 16_777_216 },
      http: { port: 65_535 },
      buffer: { maxEntries: 1_000_000 },
    },
    { playwright: { port: 1, version: '1.57.0-beta-1' }, mcp: { port: 1 } },
    { playwright: { port: 65_535, version: null }, mcp: { port: 65_535 } },
    { http: { host: '::', allowedHosts: ['*', 'a', 'vm-1.example.test'] } },
    { http: { allowedHosts: [] } },
    { tcp: { host: 'localhost', encoding: 'windows-1252' }, playwright: { enabled: false } },
    { tcp: { encoding: 'shift_jis' } },
    { mcp: { enabled: false }, log: { level: 'error', file: null, consoleSpeech: true } },
    { log: { level: 'warn', file: 'bridge.log' } },
    { log: { level: 'info' } },
    { log: { level: 'debug' } },
  ])('keeps accepting %j', (patch) => {
    expect(validatePatch(patch)).toEqual(patch);
  });

  it.each(['1.56', 'latest', '^1.56.1', '1.56.1 && calc', '1.56.1;x', ' 1.56.1'])(
    'rejects the version %j',
    (version) => {
      expect(fieldOf({ playwright: { version } })).toBe('playwright.version');
    },
  );

  it.each(['valueOf', 'constructor', 'toString', '__proto__'])(
    'rejects %s as an unknown setting, not a crash',
    (key) => {
      expect(fieldOf({ tcp: JSON.parse(`{"${key}": 1}`) as unknown })).toBe(`tcp.${key}`);
      expect(fieldOf(JSON.parse(`{"${key}": {}}`) as unknown)).toBe(key);
    },
  );
});
