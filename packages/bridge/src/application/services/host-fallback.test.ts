import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, type Config, type ConfigField } from '../../domain/config/index.js';
import type { HostCheck } from '../ports/out/host-check.js';
import { fallBackFromUnusableHosts } from './host-fallback.js';

const bad = (...hosts: string[]): HostCheck => ({
  cannotListen: (host) => Promise.resolve(hosts.includes(host) ? `no ${host}` : undefined),
});

const howToFix = (field: ConfigField) => `correct ${field} by hand`;

function configWith(tcpHost: string, httpHost: string): Config {
  return {
    ...DEFAULT_CONFIG,
    tcp: { ...DEFAULT_CONFIG.tcp, host: tcpHost },
    http: { ...DEFAULT_CONFIG.http, host: httpHost },
  };
}

describe('fallBackFromUnusableHosts', () => {
  it('replaces a saved host that cannot be bound by loopback and warns', async () => {
    const config = configWith('10.9.9.9', '10.8.8.8');
    const file = { tcp: { host: '10.9.9.9' }, http: { host: '10.8.8.8' } };
    const result = await fallBackFromUnusableHosts(
      config,
      file,
      new Map(),
      bad('10.9.9.9', '10.8.8.8'),
      howToFix,
    );
    expect(result.config.tcp.host).toBe('127.0.0.1');
    expect(result.config.http.host).toBe('127.0.0.1');
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings[0]).toMatch(/^The saved tcp\.host "10\.9\.9\.9" cannot be used \(no/);
    expect(result.warnings[0]).toMatch(/unchanged: correct tcp\.host by hand\.$/);
    expect(result.warnings[1]).toContain('http.host');
    expect(result.warnings[1]).toContain(
      'Listening on "127.0.0.1" for this run, so only this machine can reach it.',
    );
  });

  it.each(['192.168.1.5', '0.0.0.0', '::', '::1', 'vm.lab.example'])(
    'never opens the HTTP port to other machines in place of %s',
    async (host) => {
      const { config } = await fallBackFromUnusableHosts(
        configWith('127.0.0.1', host),
        { http: { host } },
        new Map(),
        bad(host),
        howToFix,
      );
      expect(config).toEqual(configWith('127.0.0.1', '127.0.0.1'));
    },
  );

  it('keeps a saved host that can be bound', async () => {
    const config = configWith('127.0.0.1', '10.8.8.8');
    const result = await fallBackFromUnusableHosts(
      config,
      { http: { host: '10.8.8.8' } },
      new Map(),
      bad(),
      howToFix,
    );
    expect(result).toEqual({ config, warnings: [] });
    expect(result.config).toBe(config);
  });

  it('leaves a host a flag or variable sets, and one the file does not set', async () => {
    const config = configWith('10.9.9.9', '10.8.8.8');
    const pinned = new Map<ConfigField, string>([['tcp.host', '--tcp-host']]);
    const result = await fallBackFromUnusableHosts(
      config,
      { tcp: { host: '10.9.9.9' } },
      pinned,
      bad('10.9.9.9', '10.8.8.8'),
      howToFix,
    );
    expect(result.config).toBe(config);
    expect(result.warnings).toEqual([]);
  });
});
