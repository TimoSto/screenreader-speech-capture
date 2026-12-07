import { describe, expect, it } from 'vitest';
import { FakeProcessSupervisor } from '../../../test/fakes.js';
import type { ServiceName } from '../../domain/child-service.js';
import {
  DEFAULT_CONFIG,
  mergeConfig,
  validatePatch,
  type Config,
  type ConfigPatch,
} from '../../domain/config/index.js';
import { ChildServicesService } from './child-services-service.js';

const config = (patch: ConfigPatch = {}) => mergeConfig(DEFAULT_CONFIG, validatePatch(patch));

function setup(patch: ConfigPatch = {}) {
  let current: Config = config(patch);
  const supervisors: Record<ServiceName, FakeProcessSupervisor> = {
    playwright: new FakeProcessSupervisor(),
    mcp: new FakeProcessSupervisor(),
  };
  const services = new ChildServicesService({ supervisors, config: () => current });
  return { services, supervisors, use: (next: Config) => (current = next) };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('ChildServicesService', () => {
  it('starts only the enabled services and resolves once they settled', async () => {
    const { services, supervisors } = setup({ mcp: { enabled: false } });
    let done = false;
    void services.startEnabled().then(() => (done = true));
    expect(supervisors.playwright.calls).toEqual(['start']);
    expect(supervisors.mcp.calls).toEqual([]);
    await flush();
    expect(done).toBe(false);
    supervisors.playwright.settle();
    await flush();
    expect(done).toBe(true);
  });

  it('stops all services, even if one fails, then rethrows', async () => {
    const { services, supervisors } = setup();
    supervisors.playwright.failStop = true;
    await expect(services.stopAll()).rejects.toThrow('cannot stop');
    expect(supervisors.mcp.calls).toEqual(['stop']);
  });

  it('tells where a service is reached, from the live config', () => {
    const { services, supervisors, use } = setup();
    supervisors.playwright.state = 'running';
    expect(services.reachability('playwright')).toEqual({ port: 3000 });
    expect(services.reachability('mcp')).toEqual({
      unavailable: 'Playwright MCP is not running (state: stopped)',
    });
    use(config({ mcp: { enabled: false } }));
    expect(services.reachability('mcp')).toEqual({ unavailable: 'Playwright MCP is disabled' });
  });

  it("gives each service's process id", () => {
    const { services, supervisors } = setup();
    supervisors.mcp.processId = 100;
    expect(services.pid('mcp')).toBe(100);
    expect(services.pid('playwright')).toBeNull();
  });
});
