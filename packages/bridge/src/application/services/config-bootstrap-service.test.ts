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

const noVariables = { settings: {}, sources: new Map<ConfigField, string>() };
const variable = (field: ConfigField, name: string, settings: object) => ({
  settings,
  sources: new Map<ConfigField, string>([[field, name]]),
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
    expect(config.http.host).toBe('127.0.0.1');
    expect(warnings).toEqual([expect.stringContaining('typo')]);
    expect(await store.load()).toEqual({ http: { host: 'typo' } });
  });

  it('saves a patch to the file', async () => {
    const { service, store } = setup({ tcp: { port: 1 } });
    const warnings: string[] = [];
    await service.save({ http: { port: 7 } }, noVariables, (warning) => warnings.push(warning));
    expect(await store.load()).toEqual({ tcp: { port: 1 }, http: { port: 7 } });
    expect(warnings).toEqual([]);
  });

  it('passes on the warnings of a save, also when it fails', async () => {
    const { service } = setup({ tcp: { port: 1, color: 'red' } });
    const warnings: string[] = [];
    const environment = variable('http.port', 'SR_SPEECH_HTTP_PORT', { http: { port: 8 } });
    const warn = (warning: string) => warnings.push(warning);
    await service.save({ http: { port: 7 } }, environment, warn);
    expect(warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining('tcp.color'),
        expect.stringMatching(/^http\.port: saved to .*, but SR_SPEECH_HTTP_PORT overrides it/),
      ]),
    );
    warnings.length = 0;
    await expect(service.save({ tcp: { port: 'x' } }, environment, warn)).rejects.toThrow(AppError);
    expect(warnings).toEqual([expect.stringContaining('tcp.color')]);
  });

  it('rejects an invalid patch and a host that cannot be bound', async () => {
    const { service } = setup({}, ['typo']);
    const warn = () => undefined;
    await expect(service.save({ tcp: { port: 'x' } }, noVariables, warn)).rejects.toThrow(AppError);
    await expect(service.save({ http: { host: 'typo' } }, noVariables, warn)).rejects.toThrow(
      AppError,
    );
  });

  describe('checks a save against what the next start uses', () => {
    const httpPort = (port: number) =>
      variable('http.port', 'SR_SPEECH_HTTP_PORT', { http: { port } });
    const warn = () => undefined;

    it('refuses a port an environment variable gives to another listener', async () => {
      const { service, store } = setup();
      await expect(service.save({ tcp: { port: 6000 } }, httpPort(6000), warn)).rejects.toThrow(
        'tcp.port: port 6000 is already used by http.port',
      );
      expect(store.saved).toBeUndefined();
    });

    it('refuses a port a variable keeps for a listener that the patch moves away', async () => {
      const { service, store } = setup();
      const patch = { http: { port: 6000 }, tcp: { port: 5151 } };
      await expect(service.save(patch, httpPort(5151), warn)).rejects.toThrow(
        'tcp.port: port 5151 is already used by http.port',
      );
      expect(store.saved).toBeUndefined();
    });

    it('takes a port that a variable moves another listener away from', async () => {
      const { service, store } = setup();
      await service.save({ tcp: { port: 5151 } }, httpPort(6000), warn);
      expect(store.saved).toEqual({ tcp: { port: 5151 } });
    });

    it('can correct a file that has two listeners on one port', async () => {
      const { service, store } = setup({ tcp: { port: 5151 } });
      await service.save({ tcp: { port: 4450 } }, noVariables, warn);
      expect(store.saved).toEqual({ tcp: { port: 4450 } });
    });

    it('names an invalid variable', async () => {
      const { service, store } = setup();
      const save = service.save({ tcp: { port: 4450 } }, httpPort(70000), warn);
      await expect(save).rejects.toThrow(ConfigError);
      await expect(save).rejects.toThrow('Invalid SR_SPEECH_HTTP_PORT: http.port');
      expect(store.saved).toBeUndefined();
    });
  });
});
