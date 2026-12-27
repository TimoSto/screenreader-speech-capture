import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, expectTypeOf, it, onTestFinished, vi } from 'vitest';
import { FakePage } from '../test/fakes.js';
import type { NativeInput } from './application/ports/in/native-input.js';
import type {
  BridgeHealth,
  SpeechCapture,
  SpeechCursorControl,
  SpeechMarkers,
  SpeechSessions,
  SpeechTranscript,
  SpeechWaits,
} from './application/ports/in/speech-capture.js';
import { SpeechCaptureService } from './application/services/speech-capture-service.js';
import { ClientConfigError } from './domain/errors.js';
import { createClientConfig, SpeechCaptureClient } from './main.js';

describe('createClientConfig (default wiring)', () => {
  it('reads SR_SPEECH_URL from the given env', async () => {
    expect(await createClientConfig({ SR_SPEECH_URL: 'http://env:1/' }).get('url')).toEqual({
      key: 'url',
      value: 'http://env:1',
      source: 'env',
    });
  });

  it('warns once about a setting it does not know', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sr-client-main-'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    onTestFinished(async () => {
      warn.mockRestore();
      await fs.rm(dir, { recursive: true, force: true });
    });
    const file = path.join(dir, 'client.json');
    await fs.writeFile(file, '{"url":"http://vm:5151","outptu":"json"}');
    const env = { SR_SPEECH_CLIENT_CONFIG: file };
    expect((await createClientConfig(env).get('url')).value).toBe('http://vm:5151');
    await createClientConfig(env).list();
    expect(warn.mock.calls).toEqual([
      [`screenreader-speech-capture: Unknown setting "outptu" in ${file}, ignored`],
    ]);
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
  it('ignores an invalid output format in the config file, which only the CLI uses', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sr-client-main-'));
    const requested: string[] = [];
    const server = http.createServer((req, res) => {
      requested.push(req.url ?? '');
      res.writeHead(204).end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    onTestFinished(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await fs.rm(dir, { recursive: true, force: true });
    });
    const file = path.join(dir, 'client.json');
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    await fs.writeFile(file, JSON.stringify({ url, output: 'yaml' }));
    await new SpeechCaptureClient({ env: { SR_SPEECH_CLIENT_CONFIG: file } }).endSession();
    expect(requested).toHaveLength(1);
  });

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

  it('refuses a clientName that cannot be sent', () => {
    expect(() => new SpeechCaptureClient({ env: {}, clientName: 'Łukasz-PC' })).toThrow(
      ClientConfigError,
    );
  });

  it('refuses a URL with credentials before anything is sent, and does not retry it', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    onTestFinished(() => fetch.mockRestore());
    const sr = new SpeechCaptureClient({ baseUrl: 'http://user:secret@127.0.0.1:1', env: {} });
    const refused = 'URL must not contain a user name or password';
    await expect(sr.pressKeys('a')).rejects.toThrow(new ClientConfigError(refused));
    await expect(sr.waitForReady({ timeout: Infinity })).rejects.toThrow(refused);
    expect(fetch).not.toHaveBeenCalled();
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

describe('SpeechCapture', () => {
  type Parts = BridgeHealth &
    SpeechCursorControl &
    SpeechMarkers &
    SpeechSessions &
    SpeechTranscript &
    SpeechWaits;

  it('is its parts and nothing more', () => {
    expectTypeOf<keyof SpeechCapture>().toEqualTypeOf<keyof Parts>();
    expectTypeOf<Parts>().toExtend<SpeechCapture>();
    expectTypeOf<SpeechCaptureClient>().toExtend<SpeechWaits>();
  });
});

describe('SpeechCaptureClient with a signal', () => {
  const reason = new Error('the caller gave up');
  const page = () => new FakePage();

  /** Every function that talks to the bridge: a new one has to be added here. */
  const calls: Record<
    Exclude<keyof (SpeechCapture & NativeInput), 'onSpeech' | 'cursor' | 'setCursor'>,
    (sr: SpeechCaptureClient, signal: AbortSignal) => Promise<unknown>
  > = {
    getSpeech: (sr, signal) => sr.getSpeech({ signal }),
    getText: (sr, signal) => sr.getText({ signal }),
    clear: (sr, signal) => sr.clear({ signal }),
    startSession: (sr, signal) => sr.startSession('one', { signal }),
    endSession: (sr, signal) => sr.endSession({ signal }),
    deleteSession: (sr, signal) => sr.deleteSession(1, { signal }),
    sessions: (sr, signal) => sr.sessions({ signal }),
    mark: (sr, signal) => sr.mark('step', { signal }),
    findMarker: (sr, signal) => sr.findMarker('step', { signal }),
    status: (sr, signal) => sr.status({ signal }),
    waitForReady: (sr, signal) => sr.waitForReady({ signal }),
    waitForOutput: (sr, signal) => sr.waitForOutput('x', { signal }),
    waitForSequence: (sr, signal) => sr.waitForSequence(['x'], { signal }),
    waitForSilence: (sr, signal) => sr.waitForSilence({ signal }),
    record: (sr, signal) => sr.record(() => {}, { signal }),
    click: (sr, signal) => sr.click({ x: 1, y: 1 }, { signal }),
    pressKeys: (sr, signal) => sr.pressKeys('h', { signal }),
    recordClick: (sr, signal) => sr.recordClick({ x: 1, y: 1 }, { signal }),
    recordKeys: (sr, signal) => sr.recordKeys('h', { signal }),
    setFocus: (sr, signal) => sr.setFocus(page(), { signal }),
    focusBrowser: (sr, signal) => sr.focusBrowser('playwright', { signal }),
  };

  /** A bridge that never answers. */
  async function silentBridge() {
    const seen = { requests: 0, closed: 0 };
    const server = http.createServer((_req, res) => {
      seen.requests++;
      res.on('close', () => seen.closed++);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    onTestFinished(() => {
      server.closeAllConnections();
      return new Promise<void>((resolve) => server.close(() => resolve()));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return { seen, sr: new SpeechCaptureClient({ baseUrl, env: {} }) };
  }

  it.each(Object.entries(calls))('%s sends nothing once aborted', async (_name, call) => {
    const { seen, sr } = await silentBridge();
    await expect(call(sr, AbortSignal.abort(reason))).rejects.toBe(reason);
    expect(seen.requests).toBe(0);
  });

  it.each(Object.entries(calls))('%s ends its request when aborted', async (_name, call) => {
    const { seen, sr } = await silentBridge();
    const controller = new AbortController();
    const running = call(sr, controller.signal);
    await vi.waitFor(() => expect(seen.requests).toBe(1));
    controller.abort(reason);
    await expect(running).rejects.toBe(reason);
    await vi.waitFor(() => expect(seen.closed).toBe(1));
  });
});
