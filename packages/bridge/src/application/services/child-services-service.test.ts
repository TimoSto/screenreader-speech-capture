import { describe, expect, it } from 'vitest';
import { FakeProcessSupervisor } from '../../../test/fakes.js';
import type { ServiceName } from '../../domain/child-service.js';
import {
  DEFAULT_CONFIG,
  mergeConfig,
  validatePatch,
  type ConfigPatch,
} from '../../domain/config/index.js';
import { ChildServicesService } from './child-services-service.js';

const config = (patch: ConfigPatch = {}) => mergeConfig(DEFAULT_CONFIG, validatePatch(patch));

function setup(patch: ConfigPatch = {}) {
  const supervisors: Record<ServiceName, FakeProcessSupervisor> = {
    playwright: new FakeProcessSupervisor(),
  };
  const services = new ChildServicesService({ supervisors, config: config(patch) });
  return { services, supervisors };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('ChildServicesService', () => {
  it('starts only the enabled services and resolves once they settled', async () => {
    const { services, supervisors } = setup();
    let done = false;
    void services.startEnabled().then(() => (done = true));
    expect(supervisors.playwright.calls).toEqual(['start']);
    await flush();
    expect(done).toBe(false);
    supervisors.playwright.settle();
    await flush();
    expect(done).toBe(true);
  });

  it('starts no disabled service', async () => {
    const { services, supervisors } = setup({ playwright: { enabled: false } });
    await services.startEnabled();
    expect(supervisors.playwright.calls).toEqual([]);
  });

  it('resolves a start that is still pending once the services are stopped', async () => {
    const { services } = setup();
    let done = false;
    void services.startEnabled().then(() => (done = true));
    await services.stopAll();
    await flush();
    expect(done).toBe(true);
  });

  it('stops all services, even if one fails, then rethrows', async () => {
    const { services, supervisors } = setup();
    supervisors.playwright.failStop = true;
    await expect(services.stopAll()).rejects.toThrow('cannot stop');
    expect(supervisors.playwright.calls).toEqual(['stop']);
  });

  it('tells where a service is reached, or why it is not', () => {
    const { services, supervisors } = setup();
    supervisors.playwright.state = 'running';
    expect(services.reachability('playwright')).toEqual({ port: 3000 });
    supervisors.playwright.state = 'stopped';
    expect(services.reachability('playwright')).toEqual({
      unavailable: 'Playwright server is not running (state: stopped)',
    });
    const { services: without } = setup({ playwright: { enabled: false } });
    expect(without.reachability('playwright')).toEqual({
      unavailable: 'Playwright server is disabled',
    });
  });

  it("gives a service's process id", () => {
    const { services, supervisors } = setup();
    expect(services.pid('playwright')).toBeNull();
    supervisors.playwright.processId = 100;
    expect(services.pid('playwright')).toBe(100);
  });
});
