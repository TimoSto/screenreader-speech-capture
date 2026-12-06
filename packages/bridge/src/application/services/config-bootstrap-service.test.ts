import { describe, expect, it } from 'vitest';
import { MemoryConfigStore, MemoryLogger } from '../../../test/fakes.js';
import type { ConfigField } from '../../domain/config/index.js';
import { AppError, ConfigError } from '../../domain/errors.js';
import type { HostCheck } from '../ports/out/host-check.js';
import { ConfigBootstrapService } from './config-bootstrap-service.js';

const hostCheck = (bad: string[]): HostCheck => ({
  cannotListen: (host) =>
    Promise.resolve(bad.includes(host) ? `Cannot listen on ${host}` : undefined),
});

function setup(file: object = {}, bad: string[] = []) {
  const store = new MemoryConfigStore(file);
  const logger = new MemoryLogger();
  return {
    store,
    logger,
    service: new ConfigBootstrapService({ store, hostCheck: hostCheck(bad) }),
  };
}

describe('ConfigBootstrapService', () => {
  it('loads the file, then the overrides', async () => {
    const { service } = setup({ tcp: { port: 1 } });
    const loaded = await service.load(
      { http: { port: 3 } },
      new Map([['http.port', '--http-port']]),
    );
    expect(loaded.config.tcp.port).toBe(1);
    expect(loaded.config.http.port).toBe(3);
  });

  it('rejects an invalid override with a ConfigError', async () => {
    const { service } = setup();
    await expect(service.load({ tcp: { keepAlive: true } })).rejects.toThrow(ConfigError);
  });

  it('replaces a saved host that cannot be bound, for this run only', async () => {
    const { service, store, logger } = setup({ http: { host: 'typo' } }, ['typo']);
    const loaded = await service.load({});
    const config = await service.useUsableHosts(loaded, logger);
    expect(config.http.host).not.toBe('typo');
    expect(logger.lines.some((line) => line.includes('typo'))).toBe(true);
    expect(await store.load()).toEqual({ http: { host: 'typo' } });
  });

  it('saves a patch to the file', async () => {
    const { service, store, logger } = setup({ tcp: { port: 1 } });
    await service.save({ http: { port: 7 } }, new Map<ConfigField, string>(), logger);
    expect(await store.load()).toEqual({ tcp: { port: 1 }, http: { port: 7 } });
  });

  it('rejects an invalid patch and a host that cannot be bound', async () => {
    const { service, logger } = setup({}, ['typo']);
    const pinned = new Map<ConfigField, string>();
    await expect(service.save({ tcp: { port: 'x' } }, pinned, logger)).rejects.toThrow(AppError);
    await expect(service.save({ http: { host: 'typo' } }, pinned, logger)).rejects.toThrow(
      AppError,
    );
  });
});
