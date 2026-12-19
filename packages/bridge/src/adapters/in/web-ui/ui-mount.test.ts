import { LOCAL_HEADER, UI_ENV_NAMES, UI_LOGGER_KEY } from '@screenreader-speech-capture/shared';
import { mkdtempSync, writeFileSync } from 'node:fs';
import type http from 'node:http';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MemoryLogger } from '../../../../test/fakes.js';
import { bridgeApiUrl, createUiMount } from './ui-mount.js';

describe('createUiMount', () => {
  it('is undefined without a build of the UI', () => {
    const logger = new MemoryLogger();
    expect(createUiMount(new URL('./no-such-ui/', import.meta.url), logger)).toBeUndefined();
  });
});

describe('mount', () => {
  it("hands the UI the bridge's logger before it loads the app", async () => {
    const dir = mkdtempSync(`${tmpdir()}/ui-`);
    // The app's server code reads the logger when it loads, as SvelteKit's hooks may.
    writeFileSync(
      `${dir}/handler.js`,
      `globalThis[Symbol.for('screenreader-speech-capture.ui-logger')].error('from the app');
       export const handler = () => {};`,
    );
    const logger = new MemoryLogger();
    const mount = createUiMount(pathToFileURL(`${dir}/`), logger)!;
    await expect(mount.mount('http://127.0.0.1:1')).resolves.toBe('running');
    expect((globalThis as Record<symbol, unknown>)[UI_LOGGER_KEY]).toBe(logger);
    expect(logger.lines).toContain('error from the app');
  });

  it.each([
    ['throws when it loads', `throw new Error('ui broke');`, 'ui broke'],
    ['has no handler', 'export const other = 1;', 'handler.js has no `handler`'],
  ])('does not reject for an app that %s: it logs why and answers 503', async (_name, app, why) => {
    const dir = mkdtempSync(`${tmpdir()}/ui-`);
    writeFileSync(`${dir}/handler.js`, app);
    const logger = new MemoryLogger();
    const ui = createUiMount(pathToFileURL(`${dir}/`), logger)!;
    // The start of the bridge relies on this: it would leave its listeners open otherwise.
    await expect(ui.mount('http://127.0.0.1:1')).resolves.toBe('failed');
    expect(logger.lines).toContain(`error web UI failed to start: ${why}`);
    const req = { url: '/ui/', headers: {} } as http.IncomingMessage;
    await expect(ui.handler.handle(req, {} as http.ServerResponse)).rejects.toMatchObject({
      kind: 'unavailable',
    });
  });
});

describe('mount and the environment', () => {
  // The child services don't inherit the names in UI_ENV_NAMES; one missing there would leak.
  it('sets exactly the variables UI_ENV_NAMES lists', async () => {
    const dir = mkdtempSync(`${tmpdir()}/ui-`);
    writeFileSync(`${dir}/handler.js`, 'export const handler = () => {};');
    const saved = Object.fromEntries(UI_ENV_NAMES.map((name) => [name, process.env[name]]));
    for (const name of UI_ENV_NAMES) delete process.env[name];
    const before = { ...process.env };
    try {
      await createUiMount(pathToFileURL(`${dir}/`), new MemoryLogger())!.mount(
        'http://127.0.0.1:1',
      );
      const changed = Object.keys(process.env).filter((name) => process.env[name] !== before[name]);
      expect(changed.sort()).toEqual([...UI_ENV_NAMES].sort());
    } finally {
      for (const [name, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });

  it('does not read an unprefixed adapter-node variable', async () => {
    const dir = mkdtempSync(`${tmpdir()}/ui-`);
    // Stands in for adapter-node's handler, which throws on an invalid BODY_SIZE_LIMIT.
    writeFileSync(
      `${dir}/handler.js`,
      `const prefix = 'SR_UI_';
       if (Number.isNaN(Number(process.env[prefix + 'BODY_SIZE_LIMIT'] ?? 0))) throw new Error('bad limit');
       export const handler = () => {};`,
    );
    const before = process.env.BODY_SIZE_LIMIT;
    process.env.BODY_SIZE_LIMIT = 'abc';
    try {
      const logger = new MemoryLogger();
      await createUiMount(pathToFileURL(`${dir}/`), logger)!.mount('http://127.0.0.1:1');
      expect(logger.lines.filter((line) => line.startsWith('error'))).toEqual([]);
    } finally {
      if (before === undefined) delete process.env.BODY_SIZE_LIMIT;
      else process.env.BODY_SIZE_LIMIT = before;
    }
  });
});

describe('the UI handler', () => {
  it('redirects the bare address to /ui/ and hands everything else to the app', async () => {
    const dir = mkdtempSync(`${tmpdir()}/ui-`);
    writeFileSync(`${dir}/handler.js`, 'export const handler = (req, res) => res.end("app");');
    const mount = createUiMount(pathToFileURL(`${dir}/`), new MemoryLogger());
    await mount!.mount('http://127.0.0.1:1');

    let remoteAddress = '127.0.0.1';
    const call = async (url: string) => {
      const out: {
        status?: number;
        headers?: http.OutgoingHttpHeaders;
        body?: string | undefined;
      } = {};
      const res = {
        writeHead(status: number, headers: http.OutgoingHttpHeaders) {
          out.status = status;
          out.headers = headers;
          return res;
        },
        end(body?: string) {
          out.body = body;
        },
      };
      const req = {
        url,
        headers: { [LOCAL_HEADER]: 'spoofed' },
        socket: { remoteAddress },
      } as unknown as http.IncomingMessage;
      await mount!.handler.handle(req, res as unknown as http.ServerResponse);
      return { ...out, req };
    };

    expect(await call('/')).toMatchObject({ status: 302, headers: { location: '/ui/' } });
    const app = await call('/ui/settings');
    expect(app.body).toBe('app');
    // adapter-node would otherwise assume https and SvelteKit's CSRF check would refuse the UI's DELETEs.
    expect(process.env.SR_UI_PROTOCOL_HEADER).toBeDefined();
    expect(app.req.headers[process.env.SR_UI_PROTOCOL_HEADER!]).toBe('http');
    expect(app.req.headers[LOCAL_HEADER]).toBe('1');

    // From another machine the header is gone, even when the client sent one.
    remoteAddress = '203.0.113.7';
    expect((await call('/ui/')).req.headers[LOCAL_HEADER]).toBeUndefined();
  });
});

describe('the UI handler data paths', () => {
  it('names the UI data routes of the shared contract and nothing else', () => {
    const dir = mkdtempSync(`${tmpdir()}/ui-`);
    writeFileSync(`${dir}/handler.js`, 'export const handler = () => {};');
    const { handler } = createUiMount(pathToFileURL(`${dir}/`), new MemoryLogger())!;
    for (const path of ['/ui/api', '/ui/api/speech/stream']) {
      expect(handler.isDataPath(path)).toBe(true);
    }
    for (const path of ['/ui/%61pi/status', '/%75i/api/speech']) {
      expect(handler.isDataPath(path), path).toBe(true);
    }
    expect(handler.isDataPath('/ui/%E0%A4%A')).toBe(false);
    for (const path of ['/', '/ui/', '/ui/settings', '/ui/api-docs', '/ui/_app/immutable/a.js']) {
      expect(handler.isDataPath(path)).toBe(false);
    }
  });
});

describe('bridgeApiUrl', () => {
  it.each([
    ['0.0.0.0', 5151, 'http://127.0.0.1:5151'],
    ['', 5151, 'http://127.0.0.1:5151'],
    ['::', 5151, 'http://[::1]:5151'],
    ['127.0.0.1', 1234, 'http://127.0.0.1:1234'],
    ['192.168.1.5', 80, 'http://192.168.1.5:80'],
    ['fe80::1', 80, 'http://[fe80::1]:80'],
  ])('%j → %s', (host, port, url) => {
    expect(bridgeApiUrl(host, port)).toBe(url);
  });
});
