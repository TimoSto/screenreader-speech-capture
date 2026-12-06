import { describe, expect, it } from 'vitest';
import { MemoryLogger } from '../../../test/fakes.js';
import { DEFAULT_CONFIG, type Config, type ConfigField } from '../../domain/config/index.js';
import type { HostCheck } from '../ports/out/host-check.js';
import { fallBackFromUnusableHosts } from './host-fallback.js';

const bad = (...hosts: string[]): HostCheck => ({
  cannotListen: (host) => Promise.resolve(hosts.includes(host) ? `no ${host}` : undefined),
});

function configWith(tcpHost: string, httpHost: string): Config {
  return {
    ...DEFAULT_CONFIG,
    tcp: { ...DEFAULT_CONFIG.tcp, host: tcpHost },
    http: { ...DEFAULT_CONFIG.http, host: httpHost },
  };
}

describe('fallBackFromUnusableHosts', () => {
  it('replaces a saved host that cannot be bound by its default and warns', async () => {
    const logger = new MemoryLogger();
    const config = configWith('10.9.9.9', '10.8.8.8');
    const file = { tcp: { host: '10.9.9.9' }, http: { host: '10.8.8.8' } };
    const result = await fallBackFromUnusableHosts(config, file, new Map(), {
      hostCheck: bad('10.9.9.9', '10.8.8.8'),
      logger,
    });
    expect(result.tcp.host).toBe(DEFAULT_CONFIG.tcp.host);
    expect(result.http.host).toBe(DEFAULT_CONFIG.http.host);
    expect(logger.lines).toHaveLength(2);
    expect(logger.lines[0]).toMatch(/^warn The saved tcp\.host "10\.9\.9\.9" cannot be used \(no/);
    expect(logger.lines[1]).toContain('http.host');
  });

  it('keeps a saved host that can be bound', async () => {
    const logger = new MemoryLogger();
    const config = configWith('127.0.0.1', '10.8.8.8');
    const result = await fallBackFromUnusableHosts(
      config,
      { http: { host: '10.8.8.8' } },
      new Map(),
      { hostCheck: bad(), logger },
    );
    expect(result).toBe(config);
    expect(logger.lines).toEqual([]);
  });

  it('leaves a host a flag or variable sets, and one the file does not set', async () => {
    const logger = new MemoryLogger();
    const config = configWith('10.9.9.9', '10.8.8.8');
    const pinned = new Map<ConfigField, string>([['tcp.host', '--tcp-host']]);
    const result = await fallBackFromUnusableHosts(config, { tcp: { host: '10.9.9.9' } }, pinned, {
      hostCheck: bad('10.9.9.9', '10.8.8.8'),
      logger,
    });
    expect(result).toBe(config);
    expect(logger.lines).toEqual([]);
  });
});
