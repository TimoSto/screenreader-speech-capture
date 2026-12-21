import { describe, expect, it } from 'vitest';
import { FakeProcessSupervisor } from '../../../test/fakes.js';
import {
  DEFAULT_CONFIG,
  mergeConfig,
  validatePatch,
  type ConfigPatch,
} from '../../domain/config/index.js';
import { PlaywrightService } from './playwright-service.js';

const config = (patch: ConfigPatch = {}) => mergeConfig(DEFAULT_CONFIG, validatePatch(patch));

function setup(patch: ConfigPatch = {}) {
  const supervisor = new FakeProcessSupervisor();
  const service = new PlaywrightService({ supervisor, config: config(patch) });
  return { service, supervisor };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('PlaywrightService', () => {
  it('starts the enabled service and resolves once it settled', async () => {
    const { service, supervisor } = setup();
    let done = false;
    void service.start().then(() => (done = true));
    expect(supervisor.calls).toEqual(['start']);
    await flush();
    expect(done).toBe(false);
    supervisor.settle();
    await flush();
    expect(done).toBe(true);
  });

  it('does not start a disabled service', async () => {
    const { service, supervisor } = setup({ playwright: { enabled: false } });
    await service.start();
    expect(supervisor.calls).toEqual([]);
  });

  it('resolves a start that is still pending once the service is stopped', async () => {
    const { service } = setup();
    let done = false;
    void service.start().then(() => (done = true));
    await service.stop();
    await flush();
    expect(done).toBe(true);
  });

  it('rejects if the service fails to stop', async () => {
    const { service, supervisor } = setup();
    supervisor.failStop = true;
    await expect(service.stop()).rejects.toThrow('cannot stop');
    expect(supervisor.calls).toEqual(['stop']);
  });

  it('tells where the service is reached, or why it is not', () => {
    const { service, supervisor } = setup();
    supervisor.state = 'running';
    expect(service.reachability()).toEqual({ port: 3000 });
    supervisor.state = 'stopped';
    expect(service.reachability()).toEqual({
      unavailable: 'Playwright server is not running (state: stopped)',
    });
    const { service: without } = setup({ playwright: { enabled: false } });
    expect(without.reachability()).toEqual({
      unavailable: 'Playwright server is disabled',
    });
  });

  it('gives the process id of the service', () => {
    const { service, supervisor } = setup();
    expect(service.pid()).toBeNull();
    supervisor.processId = 100;
    expect(service.pid()).toBe(100);
  });
});
