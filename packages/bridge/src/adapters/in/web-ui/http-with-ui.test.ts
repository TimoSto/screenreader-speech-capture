import { setImmediate } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { HttpWithUi } from './http-with-ui.js';

const SETTINGS = { host: '0.0.0.0', port: 5151, allowedHosts: [] };

/** A server and a UI that record their calls; the server listens once `listening` is called. */
function fakes() {
  const calls: string[] = [];
  let listening!: (port: number) => void;
  const server = {
    start: (settings: typeof SETTINGS) => {
      calls.push(`start ${settings.host}:${settings.port}`);
      return new Promise<number>((resolve) => (listening = resolve));
    },
    stop: () => {
      calls.push('stop');
      return Promise.resolve();
    },
  };
  const ui = {
    mount: (apiUrl: string): Promise<'running' | 'failed'> => {
      calls.push(`mount ${apiUrl}`);
      return Promise.resolve('running');
    },
  };
  return { calls, server, ui, listening: (port: number) => listening(port) };
}

describe('HttpWithUi', () => {
  it('mounts the UI only once the server listens, on the bound port', async () => {
    const { calls, server, ui, listening } = fakes();
    const started = new HttpWithUi(server, SETTINGS, ui).start();
    expect(calls).toEqual(['start 0.0.0.0:5151']);
    listening(6000);
    await expect(started).resolves.toEqual({ port: 6000, webUi: 'running' });
    expect(calls).toEqual(['start 0.0.0.0:5151', 'mount http://127.0.0.1:6000']);
  });

  it('is started only once the UI has loaded', async () => {
    const { server, ui, listening } = fakes();
    let loaded!: () => void;
    ui.mount = () => new Promise((resolve) => (loaded = () => resolve('running')));
    let started = false;
    const start = new HttpWithUi(server, SETTINGS, ui).start().then(() => (started = true));
    listening(6000);
    await setImmediate();
    expect(started).toBe(false);
    loaded();
    await start;
    expect(started).toBe(true);
  });

  it('starts only the server without a UI', async () => {
    const { calls, server, listening } = fakes();
    const started = new HttpWithUi(server, SETTINGS).start();
    listening(5151);
    await expect(started).resolves.toEqual({ port: 5151, webUi: 'off' });
    expect(calls).toEqual(['start 0.0.0.0:5151']);
  });

  it('reports a UI that failed to load', async () => {
    const { server, ui, listening } = fakes();
    ui.mount = () => Promise.resolve('failed');
    const started = new HttpWithUi(server, SETTINGS, ui).start();
    listening(6000);
    await expect(started).resolves.toEqual({ port: 6000, webUi: 'failed' });
  });

  it('does not mount the UI if the server fails to start', async () => {
    const { calls, server, ui } = fakes();
    server.start = () => Promise.reject(new Error('port in use'));
    await expect(new HttpWithUi(server, SETTINGS, ui).start()).rejects.toThrow('port in use');
    expect(calls).toEqual([]);
  });

  it('stops the server', async () => {
    const { calls, server, ui } = fakes();
    await new HttpWithUi(server, SETTINGS, ui).stop();
    expect(calls).toEqual(['stop']);
  });
});
