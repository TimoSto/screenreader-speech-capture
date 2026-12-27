import { describe, expect, expectTypeOf, it } from 'vitest';
import { AppError } from '../errors.js';
import { DEFAULT_CONFIG } from './defaults.js';
import { applyPatch, assertDistinctPorts, mergeConfig, mergePatch, startConfig } from './merge.js';
import { validatePatch } from './validate.js';

function fieldOf(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).kind).toBe('invalid');
    return (error as AppError).details?.field;
  }
  throw new Error('expected an error');
}

describe('mergeConfig', () => {
  it('takes only a checked patch', () => {
    // A plain object hasn't been through `validatePatch`, so the compiler refuses it.
    // @ts-expect-error -- not a CheckedConfigPatch
    expectTypeOf(mergeConfig).toBeCallableWith(DEFAULT_CONFIG, { tcp: { port: -1 } });
    expectTypeOf(mergeConfig).toBeCallableWith(DEFAULT_CONFIG, validatePatch({}));
  });

  it('returns the base for an empty patch', () => {
    expect(mergeConfig(DEFAULT_CONFIG, validatePatch({}))).toEqual(DEFAULT_CONFIG);
  });

  it('merges per section and keeps the other values', () => {
    const merged = mergeConfig(
      DEFAULT_CONFIG,
      validatePatch({ tcp: { port: 5000 }, log: { level: 'debug' } }),
    );
    expect(merged.tcp).toEqual({ ...DEFAULT_CONFIG.tcp, port: 5000 });
    expect(merged.log.level).toBe('debug');
    expect(merged.http).toEqual(DEFAULT_CONFIG.http);
  });

  it("does not share the caller's arrays", () => {
    const allowedHosts = ['vm'];
    const merged = mergeConfig(DEFAULT_CONFIG, validatePatch({ http: { allowedHosts } }));
    allowedHosts.push('other');
    expect(merged.http.allowedHosts).toEqual(['vm']);
  });

  it('does not change the base', () => {
    mergeConfig(DEFAULT_CONFIG, validatePatch({ tcp: { port: 5000 } }));
    expect(DEFAULT_CONFIG.tcp.port).toBe(4449);
  });
});

describe('mergePatch', () => {
  it('puts the patch on top of the base, per setting', () => {
    expect(
      mergePatch(
        validatePatch({ tcp: { port: 1, host: 'a' }, log: { level: 'debug' } }),
        validatePatch({ tcp: { port: 2 } }),
      ),
    ).toEqual({ tcp: { port: 2, host: 'a' }, log: { level: 'debug' } });
  });
});

describe('assertDistinctPorts', () => {
  it('accepts the defaults and ignores port 0', () => {
    expect(() => assertDistinctPorts(DEFAULT_CONFIG)).not.toThrow();
    const zero = mergeConfig(
      DEFAULT_CONFIG,
      validatePatch({ tcp: { port: 0 }, http: { port: 0 } }),
    );
    expect(() => assertDistinctPorts(zero)).not.toThrow();
  });

  it('names the second field that reuses a port', () => {
    const clash = mergeConfig(DEFAULT_CONFIG, validatePatch({ playwright: { port: 4449 } }));
    expect(fieldOf(() => assertDistinctPorts(clash))).toBe('playwright.port');
    const withBridge = mergeConfig(DEFAULT_CONFIG, validatePatch({ playwright: { port: 5151 } }));
    expect(fieldOf(() => assertDistinctPorts(withBridge))).toBe('playwright.port');
  });

  it('names the changed field, whichever comes first', () => {
    const clash = mergeConfig(DEFAULT_CONFIG, validatePatch({ tcp: { port: 5151 } }));
    expect(fieldOf(() => assertDistinctPorts(clash))).toBe('http.port');
    expect(fieldOf(() => assertDistinctPorts(clash, new Set(['tcp.port'])))).toBe('tcp.port');
    expect(() => assertDistinctPorts(clash, new Set(['tcp.port']))).toThrow(
      'tcp.port: port 5151 is already used by http.port',
    );
  });

  it('ignores a disabled service', () => {
    const config = mergeConfig(
      DEFAULT_CONFIG,
      validatePatch({ playwright: { port: 4449, enabled: false } }),
    );
    expect(() => assertDistinctPorts(config)).not.toThrow();
  });
});

describe('startConfig', () => {
  it('puts the file on the defaults, and the overrides on top', () => {
    const config = startConfig(
      validatePatch({ tcp: { port: 4000, host: '127.0.0.1' } }),
      validatePatch({ tcp: { port: 4001 } }),
    );
    expect(config.tcp).toEqual({ ...DEFAULT_CONFIG.tcp, port: 4001, host: '127.0.0.1' });
    expect(config.http).toEqual(DEFAULT_CONFIG.http);
  });
});

describe('applyPatch', () => {
  it('returns the checked changes and the configuration with them', () => {
    const { changes, merged } = applyPatch(DEFAULT_CONFIG, { tcp: { port: 4000 } });
    expect(changes).toEqual({ tcp: { port: 4000 } });
    expect(merged).toEqual(mergeConfig(DEFAULT_CONFIG, changes));
  });

  it('refuses a bad setting', () => {
    expect(fieldOf(() => applyPatch(DEFAULT_CONFIG, { tcp: { port: -1 } }))).toBe('tcp.port');
  });

  it('names the port the patch changes when it collides', () => {
    expect(fieldOf(() => applyPatch(DEFAULT_CONFIG, { tcp: { port: 5151 } }))).toBe('tcp.port');
  });

  it('names the patched port that collides, not another patched one', () => {
    const patch = { tcp: { port: 4000 }, http: { port: 3000 } };
    expect(fieldOf(() => applyPatch(DEFAULT_CONFIG, patch))).toBe('http.port');
  });
});
