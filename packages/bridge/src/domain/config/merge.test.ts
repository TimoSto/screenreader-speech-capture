import { describe, expect, it } from 'vitest';
import { AppError } from '../errors.js';
import { DEFAULT_CONFIG } from './defaults.js';
import { assertDistinctPorts, mergeConfig, mergePatch } from './merge.js';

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
  it('returns the base for an empty patch', () => {
    expect(mergeConfig(DEFAULT_CONFIG, {})).toEqual(DEFAULT_CONFIG);
  });

  it('merges per section and keeps the other values', () => {
    const merged = mergeConfig(DEFAULT_CONFIG, { tcp: { port: 5000 }, log: { level: 'debug' } });
    expect(merged.tcp).toEqual({ ...DEFAULT_CONFIG.tcp, port: 5000 });
    expect(merged.log.level).toBe('debug');
    expect(merged.http).toEqual(DEFAULT_CONFIG.http);
  });

  it("does not share the caller's arrays", () => {
    const allowedHosts = ['vm'];
    const merged = mergeConfig(DEFAULT_CONFIG, { http: { allowedHosts } });
    allowedHosts.push('other');
    expect(merged.http.allowedHosts).toEqual(['vm']);
  });

  it('does not change the base', () => {
    mergeConfig(DEFAULT_CONFIG, { tcp: { port: 5000 } });
    expect(DEFAULT_CONFIG.tcp.port).toBe(4449);
  });
});

describe('mergePatch', () => {
  it('puts the patch on top of the base, per setting', () => {
    expect(
      mergePatch({ tcp: { port: 1, host: 'a' }, log: { level: 'debug' } }, { tcp: { port: 2 } }),
    ).toEqual({ tcp: { port: 2, host: 'a' }, log: { level: 'debug' } });
  });
});

describe('assertDistinctPorts', () => {
  it('accepts the defaults and ignores port 0', () => {
    expect(() => assertDistinctPorts(DEFAULT_CONFIG)).not.toThrow();
    const zero = mergeConfig(DEFAULT_CONFIG, { tcp: { port: 0 }, http: { port: 0 } });
    expect(() => assertDistinctPorts(zero)).not.toThrow();
  });

  it('names the second field that reuses a port', () => {
    const clash = mergeConfig(DEFAULT_CONFIG, { mcp: { port: 3000 } });
    expect(fieldOf(() => assertDistinctPorts(clash))).toBe('mcp.port');
    const withBridge = mergeConfig(DEFAULT_CONFIG, { playwright: { port: 5151 } });
    expect(fieldOf(() => assertDistinctPorts(withBridge))).toBe('playwright.port');
  });

  it('names the changed field, whichever comes first', () => {
    const clash = mergeConfig(DEFAULT_CONFIG, { tcp: { port: 5151 } });
    expect(fieldOf(() => assertDistinctPorts(clash))).toBe('http.port');
    expect(fieldOf(() => assertDistinctPorts(clash, 'tcp.port'))).toBe('tcp.port');
    expect(() => assertDistinctPorts(clash, 'tcp.port')).toThrow(
      'tcp.port: port 5151 is already used by http.port',
    );
  });

  it('ignores a disabled service', () => {
    const config = mergeConfig(DEFAULT_CONFIG, { mcp: { port: 3000, enabled: false } });
    expect(() => assertDistinctPorts(config)).not.toThrow();
  });
});
