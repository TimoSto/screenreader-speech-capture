import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { SpeechCaptureService } from './application/services/speech-capture-service.js';
import { createClientConfig, SpeechCaptureClient } from './main.js';

describe('createClientConfig (default wiring)', () => {
  it('reads SR_SPEECH_URL from the given env', async () => {
    expect(await createClientConfig({ SR_SPEECH_URL: 'http://env:1/' }).get('url')).toEqual({
      key: 'url',
      value: 'http://env:1',
      source: 'env',
    });
  });

  it('stores in the file named by SR_SPEECH_CLIENT_CONFIG', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sr-client-main-'));
    try {
      const file = path.join(dir, 'client.json');
      const config = createClientConfig({ SR_SPEECH_CLIENT_CONFIG: file });
      expect(config.location).toBe(file);
      await config.set('url', 'http://from-file:1');
      expect(await config.get('url')).toMatchObject({
        value: 'http://from-file:1',
        source: 'config',
      });
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

describe('SpeechCaptureClient', () => {
  /** The client name the bridge sees from a client with these options. */
  async function sentName(options: ConstructorParameters<typeof SpeechCaptureClient>[0]) {
    let sent: string | undefined;
    const server = http.createServer((req, res) => {
      sent = req.headers['x-sr-speech-client'] as string;
      res.writeHead(204).end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())));
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    await new SpeechCaptureClient({ baseUrl, ...options }).endSession();
    return sent;
  }

  it('names itself by the option, then SR_SPEECH_CLIENT_NAME, then host and process', async () => {
    const env = { SR_SPEECH_CLIENT_NAME: 'checkout agent' };
    expect(await sentName({ env, clientName: 'given' })).toBe('given');
    expect(await sentName({ env })).toBe('checkout agent');
    expect(await sentName({ env: {} })).toBe(`${os.hostname()} pid ${process.pid}`);
  });

  it('wraps the service instead of exposing its internals', () => {
    const client = new SpeechCaptureClient({ baseUrl: 'http://localhost:1', env: {} });
    expect(client).not.toBeInstanceOf(SpeechCaptureService);
    expect(Object.keys(client)).toEqual([]);
    expect('deps' in client).toBe(false);
    expect('search' in client).toBe(false);
    expect(client.cursor()).toBe(0);
    client.setCursor(7);
    expect(client.cursor()).toBe(7);
  });
});
