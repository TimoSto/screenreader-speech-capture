import { error } from '@sveltejs/kit';
import { describe, expect, it } from 'vitest';
import type { BridgeApi } from '#lib/server/bridge-api.js';
import { configWith } from '../test/config.js';
import { bridgeWith } from '../test/route.js';
import { sessionWith } from '../test/session.js';
import { statusWith } from '../test/status.js';
import { load as layout } from './+layout.server.js';
import { load as monitor } from './+page.server.js';
import { load as settings } from './settings/+page.server.js';
import { load as instructions } from './setup/instructions/+page.server.js';

/** Runs a load with the parts of SvelteKit's event the loads use. */
function run(
  load: (event: never) => unknown,
  methods: Partial<BridgeApi>,
  cookies: Record<string, string> = {},
): Promise<unknown> {
  const locals = { bridge: bridgeWith(methods), local: true };
  const event = { locals, cookies: { get: (name: string) => cookies[name] } };
  return Promise.resolve(load(event as never));
}

/** What the bridge API does when the bridge doesn't answer. */
const down = () => new Promise<never>(() => error(502, 'The bridge is not reachable'));
const bug = () => Promise.reject(new TypeError('boom'));

describe('the layout load', () => {
  it('reads the status, and goes without it when the bridge is down', async () => {
    const status = statusWith();
    expect(await run(layout, { status: () => Promise.resolve(status) })).toEqual({
      status,
      local: true,
    });
    expect(await run(layout, { status: down })).toEqual({ status: null, local: true });
  });

  it('does not hide a bug as an unreachable bridge', async () => {
    await expect(run(layout, { status: bug })).rejects.toThrow('boom');
  });
});

describe('the Monitor load', () => {
  const list = { sessions: [sessionWith()], currentId: 1, outsideEntries: 0 };

  it('reads the list and the saved choice of the pane', async () => {
    const sessions = () => Promise.resolve(list);
    expect(await run(monitor, { sessions })).toMatchObject({
      sessions: list,
      paneCollapsed: false,
    });
    expect(await run(monitor, { sessions }, { 'sr-sessions-collapsed': '1' })).toMatchObject({
      paneCollapsed: true,
    });
  });

  it('goes without the list when the bridge is down', async () => {
    expect(await run(monitor, { sessions: down })).toMatchObject({ sessions: null });
  });
});

describe('the Settings load', () => {
  it('reads the configuration, and goes without it when the bridge is down', async () => {
    const config = configWith({});
    const methods = {
      config: () => Promise.resolve(config),
      configOverrides: () => Promise.resolve({ overrides: {} }),
    };
    expect(await run(settings, methods)).toEqual({
      config: { active: config, saved: config, overrides: {} },
    });
    expect(await run(settings, { ...methods, config: down })).toEqual({ config: null });
  });
});

describe('the Instructions load', () => {
  it('names the address of the API, and leaves it out when the bridge is down', async () => {
    const config = configWith({ http: { host: '192.0.2.4' } });
    expect(await run(instructions, { config: () => Promise.resolve(config) })).toEqual({
      http: config.http,
      host: '192.0.2.4',
    });
    expect(await run(instructions, { config: down })).toEqual({ http: null, host: null });
  });
});
