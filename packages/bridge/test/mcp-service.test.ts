// Playwright MCP shares the supervisor with the Playwright server (playwright-service.test.ts
// covers it in depth). These tests check the MCP wiring: status, config changes, shutdown.
import type { StatusDto } from '@screenreader-speech-capture/shared';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { bundledMcp } from '../src/adapters/out/mcp/playwright-mcp.js';
import type { Bridge } from '../src/main.js';
import { FakeProcessTree, FakeWindowSystem, RecordingInputInjector } from './fakes.js';
import { accepts, eventually, freePort, start, api, json, post, put } from './helpers.js';
import { alive, fakeLaunch } from './processes.js';

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function status(bridge: Bridge): Promise<StatusDto> {
  return json<StatusDto>(await fetch(api(bridge, '/status')));
}

async function putConfig(bridge: Bridge, patch: object): Promise<number> {
  return (await put(bridge, '/config', patch)).status;
}

async function startWithMcp(
  pidFile?: string,
  windowSystem?: FakeWindowSystem,
  inputInjector?: RecordingInputInjector,
  processTree?: FakeProcessTree,
) {
  const port = await freePort();
  const bridge = await start(
    { mcp: { enabled: true, port } },
    {
      mcpLaunch: fakeLaunch({ pidFile }),
      ...(windowSystem ? { windowSystem } : {}),
      ...(processTree ? { processTree } : {}),
      ...(inputInjector ? { inputInjector } : {}),
    },
  );
  return { bridge, port };
}

const focus = (bridge: Bridge, body: object) => post(bridge, '/input/focus', body);

const ready = (bridge: Bridge) =>
  eventually(
    () => status(bridge),
    (s) => s.bridge.state === 'ready',
  );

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
    const tree = new FakeProcessTree();
    const { bridge } = await startWithMcp(pidFile, windows, undefined, tree);
    await ready(bridge);
    const pid = Number(await readFile(pidFile, 'utf8'));
    // The browser MCP launched, below the service process.
    tree.parents.set(pid + 1, pid);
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
    const tree = new FakeProcessTree();
    const { bridge } = await startWithMcp(pidFile, windows, injector, tree);
    await ready(bridge);
    const pid = Number(await readFile(pidFile, 'utf8'));
    tree.parents.set(pid + 1, pid);
    windows.addWindow(pid + 1, 'Checkout - Chromium');
    const press = (expectedTarget: string) =>
      post(bridge, '/input/keys', { keys: 'Enter', expectedTarget });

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
    expect(await res.json()).toMatchObject({
      error: {
        code: 'INPUT_DISABLED',
        message: "Windows can't be brought to the front: off in tests",
      },
    });
  });
});
