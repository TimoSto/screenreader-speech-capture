import type { StatusDto } from '@screenreader-speech-capture/shared';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Bridge } from '../src/main.js';
import { accepts, eventually, freePort, start, api, json } from './helpers.js';
import { alive, fakeLaunch } from './processes.js';

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function status(bridge: Bridge): Promise<StatusDto> {
  return json<StatusDto>(await fetch(api(bridge, '/status')));
}

async function startWithPlaywright(patch: object = {}, pidFile?: string) {
  const port = await freePort();
  const bridge = await start(
    { playwright: { enabled: true, port }, ...patch },
    { playwrightLaunch: fakeLaunch({ pidFile }) },
  );
  return { bridge, port };
}

const ready = (bridge: Bridge) =>
  eventually(
    () => status(bridge),
    (s) => s.bridge.state === 'ready',
  );

describe('Playwright server service', () => {
  it('is ready once the Playwright server runs, and reports it in the status', async () => {
    const { bridge, port } = await startWithPlaywright();

    const current = await ready(bridge);

    expect(current.bridge.state).toBe('ready');
    expect(current.playwright).toEqual({
      state: 'running',
      version: '1.65.2',
      port,
      restarts: 0,
      exitCode: null,
      lastError: null,
    });
    expect(await accepts(port)).toBe(true);
  });

  it('reports a disabled service as stopped and has no routes to control it', async () => {
    const bridge = await start();
    expect((await status(bridge)).playwright).toMatchObject({ state: 'stopped', port: 3000 });

    const restart = await fetch(api(bridge, '/services/playwright/restart'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
    });
    expect(restart.status).toBe(404);
  });

  it('kills the Playwright server when the bridge stops', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'services-api-'));
    dirs.push(dir);
    const pidFile = path.join(dir, 'service.pid');
    const { bridge } = await startWithPlaywright({}, pidFile);
    await ready(bridge);
    const pid = Number(await readFile(pidFile, 'utf8'));
    expect(alive(pid)).toBe(true);

    await bridge.stop();

    expect(alive(pid)).toBe(false);
  });
});
