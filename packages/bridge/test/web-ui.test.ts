import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { captureLog, logged, start } from './helpers.js';

// The real UI is built by `pnpm build` (packages/ui). Here a stand-in handler shows how the
// bridge mounts it.
const uiDir = new URL('./fixtures/fake-ui/', import.meta.url);

describe('web UI', () => {
  it('is mounted on the HTTP port, with the BFF pointed at the bridge itself', async () => {
    const bridge = await start({}, { uiDir });
    const res = await fetch(`http://127.0.0.1:${bridge.httpPort}/live`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(`ui GET /live api=http://127.0.0.1:${bridge.httpPort}`);
  });

  it('does not take the API', async () => {
    const bridge = await start({}, { uiDir });
    const res = await fetch(`http://127.0.0.1:${bridge.httpPort}/api/v1/status`);
    expect(await res.json()).toMatchObject({ bridge: { state: 'ready' } });
  });

  it('does not keep the bridge from starting when it fails to load', async () => {
    const dir = mkdtempSync(`${tmpdir()}/ui-`);
    writeFileSync(`${dir}/handler.js`, `throw new Error('ui broke');`);
    const log = captureLog();
    const bridge = await start({}, { uiDir: pathToFileURL(`${dir}/`), sinks: log.sinks });
    // The last row of the summary, so the ones above it are there too.
    await logged(log.lines, 'native input');
    const row = log.lines.find((line) => line.includes('Web UI'));
    expect(row).toMatch(/Web UI +FAILED, see the log above$/);
    const at = (path: string) => fetch(`http://127.0.0.1:${bridge.httpPort}${path}`);
    expect((await at('/api/v1/status')).status).toBe(200);
    expect((await at('/ui/')).status).toBe(503);
  });

  it('is off when there is no build of it', async () => {
    const bridge = await start({}, { uiDir: new URL('./fixtures/none/', import.meta.url) });
    expect((await fetch(`http://127.0.0.1:${bridge.httpPort}/`)).status).toBe(404);
  });
});
