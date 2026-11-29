// Playwright MCP shares the supervisor with the Playwright server (playwright-service.test.ts
// covers it in depth). These tests check the MCP wiring: status, config changes, shutdown.
import type { StatusDto } from '@screenreader-speech-capture/shared';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { bundledMcp } from '../src/adapters/out/mcp/playwright-mcp.js';
import type { Prepare } from '../src/adapters/out/process/types.js';
import type { Bridge } from '../src/main.js';
import { FakeWindowSystem, RecordingInputInjector } from './fakes.js';
import { accepts, eventually, freePort, start } from './helpers.js';

const FAKE_SERVICE = path.resolve(import.meta.dirname, 'fixtures/fake-service.mjs');

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

/** Runs the fake service instead of installing MCP. `--pid` goes to `pidFile`. */
function fakeLaunch(pidFile?: string): Prepare {
  return ({ port }) =>
    Promise.resolve({
      command: process.execPath,
      args: [FAKE_SERVICE, '--port', String(port), ...(pidFile ? ['--pid', pidFile] : [])],
    });
}

const api = (bridge: Bridge, route: string) => `http://127.0.0.1:${bridge.httpPort}/api/v1${route}`;

async function status(bridge: Bridge): Promise<StatusDto> {
  return (await (await fetch(api(bridge, '/status'))).json()) as StatusDto;
}

async function putConfig(bridge: Bridge, patch: object): Promise<number> {
  const response = await fetch(api(bridge, '/config'), {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return response.status;
}

async function startWithMcp(
  pidFile?: string,
  windowSystem?: FakeWindowSystem,
  inputInjector?: RecordingInputInjector,
) {
  const port = await freePort();
  const bridge = await start(
    { mcp: { enabled: true, port } },
    {
      mcpLaunch: fakeLaunch(pidFile),
      ...(windowSystem ? { windowSystem } : {}),
      ...(inputInjector ? { inputInjector } : {}),
    },
  );
  return { bridge, port };
}

const focus = (bridge: Bridge, body: object) =>
  fetch(api(bridge, '/input/focus'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const ready = (bridge: Bridge) =>
  eventually(
    () => status(bridge),
    (s) => s.bridge.state === 'ready',
  );

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe('Playwright MCP service', () => {
  it('is ready once MCP runs, and reports it in the status', async () => {
    const { bridge, port } = await startWithMcp();

    const current = await ready(bridge);

    expect(current.mcp).toEqual({
      state: 'running',
      version: bundledMcp().version,
      port,
      restarts: 0,
      exitCode: null,
      lastError: null,
    });
    expect(current.playwright?.state).toBe('stopped');
    expect(await accepts(port)).toBe(true);
  });

  it('rejects a version: the bundled one runs', async () => {
    const bridge = await start();
    expect(await putConfig(bridge, { mcp: { version: '0.0.85' } })).toBe(400);
  });

  it('kills MCP when the bridge stops', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'mcp-service-'));
    dirs.push(dir);
    const pidFile = path.join(dir, 'service.pid');
    const { bridge } = await startWithMcp(pidFile);
    await ready(bridge);
    const pid = Number(await readFile(pidFile, 'utf8'));
    expect(alive(pid)).toBe(true);

    await bridge.stop();

    expect(alive(pid)).toBe(false);
  });

  it('POST /input/focus brings a window of the MCP process tree to the front', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sr-mcp-'));
    dirs.push(dir);
    const pidFile = path.join(dir, 'service.pid');
    const windows = new FakeWindowSystem();
    const { bridge } = await startWithMcp(pidFile, windows);
    await ready(bridge);
    const pid = Number(await readFile(pidFile, 'utf8'));
    // The browser MCP launched, below the service process.
    windows.parents.set(pid + 1, pid);
    windows.addWindow(4242, 'Editor');
    windows.addWindow(pid + 1, 'Checkout - Chromium');

    const res = await focus(bridge, { target: 'mcp' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ title: 'Checkout - Chromium', pid: pid + 1 });
    expect(windows.focused.map((w) => w.title)).toEqual(['Checkout - Chromium']);

    const other = await focus(bridge, { target: 'playwright' });
    expect(other.status).toBe(404);
    windows.refuse = true;
    const refused = await focus(bridge, { target: 'mcp' });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: { code: 'FOCUS_FAILED' } });
  });

  it('POST /input/keys with expectedTarget sends only to a window of the MCP tree', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sr-mcp-'));
    dirs.push(dir);
    const pidFile = path.join(dir, 'service.pid');
    const windows = new FakeWindowSystem();
    const injector = new RecordingInputInjector();
    const { bridge } = await startWithMcp(pidFile, windows, injector);
    await ready(bridge);
    const pid = Number(await readFile(pidFile, 'utf8'));
    windows.parents.set(pid + 1, pid);
    windows.addWindow(pid + 1, 'Checkout - Chromium');
    const press = (expectedTarget: string) =>
      fetch(api(bridge, '/input/keys'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ keys: 'Enter', expectedTarget }),
      });

    const sent = await press('mcp');
    expect(sent.status).toBe(200);
    expect(await sent.json()).toEqual({
      window: { title: 'Checkout - Chromium', pid: pid + 1 },
    });
    expect((await press('playwright')).status).toBe(409);
    expect(injector.calls).toEqual(['tap enter']);
  });

  it('POST /input/focus answers INPUT_DISABLED where windows cannot be managed', async () => {
    const { bridge } = await startWithMcp();
    await ready(bridge);
    const res = await focus(bridge, { target: 'mcp' });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: 'INPUT_DISABLED' } });
  });
});
