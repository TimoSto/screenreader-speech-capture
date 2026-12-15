import { describe, expect, it } from 'vitest';
import { MemoryConfigStore } from '../../../test/fakes.js';
import type { ConfigField } from '../../domain/config/index.js';
import { AppError } from '../../domain/errors.js';
import { ConfigError } from '../ports/in/prepare-config.js';
import type { HostCheck } from '../ports/out/host-check.js';
import { howToFixHost } from '../../composition/startup-hints.js';
import { ConfigBootstrapService } from './config-bootstrap-service.js';

const hostCheck = (bad: string[]): HostCheck => ({
  cannotListen: (host) =>
    Promise.resolve(bad.includes(host) ? `Cannot listen on ${host}` : undefined),
});

function setup(file: object = {}, bad: string[] = []) {
  const store = new MemoryConfigStore(file);
  return {
    store,
    service: new ConfigBootstrapService({ store, hostCheck: hostCheck(bad), howToFixHost }),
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
    const { service, store } = setup({ http: { host: 'typo' } }, ['typo']);
    const loaded = await service.load({});
    const { config, warnings } = await service.useUsableHosts(loaded);
    expect(config.http.host).not.toBe('typo');
    expect(warnings).toEqual([expect.stringContaining('typo')]);
    expect(await store.load()).toEqual({ http: { host: 'typo' } });
  });

  it('saves a patch to the file', async () => {
    const { service, store } = setup({ tcp: { port: 1 } });
    const warnings: string[] = [];
    await service.save({ http: { port: 7 } }, new Map<ConfigField, string>(), (warning) =>
      warnings.push(warning),
    );
    expect(await store.load()).toEqual({ tcp: { port: 1 }, http: { port: 7 } });
    expect(warnings).toEqual([]);
  });

  it('passes on the warnings of a save, also when it fails', async () => {
    const { service } = setup({ tcp: { port: 1, color: 'red' } });
    const warnings: string[] = [];
    const pinned = new Map<ConfigField, string>([['http.port', 'SR_SPEECH_HTTP_PORT']]);
    const warn = (warning: string) => warnings.push(warning);
    await service.save({ http: { port: 7 } }, pinned, warn);
    expect(warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining('tcp.color'),
        expect.stringMatching(/^http\.port: saved to .*, but SR_SPEECH_HTTP_PORT overrides it/),
      ]),
    );
    warnings.length = 0;
    await expect(service.save({ tcp: { port: 'x' } }, pinned, warn)).rejects.toThrow(AppError);
    expect(warnings).toEqual([expect.stringContaining('tcp.color')]);
  });

  it('rejects an invalid patch and a host that cannot be bound', async () => {
    const { service } = setup({}, ['typo']);
    const pinned = new Map<ConfigField, string>();
    const warn = () => undefined;
    await expect(service.save({ tcp: { port: 'x' } }, pinned, warn)).rejects.toThrow(AppError);
    await expect(service.save({ http: { host: 'typo' } }, pinned, warn)).rejects.toThrow(AppError);
  });
});
