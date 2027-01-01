// The client against a real bridge (real TCP + HTTP sockets), fed like the socket voice.
import { API_VERSION_HEADER } from '@screenreader-speech-capture/shared';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { DisabledInputInjector } from '../../bridge/src/adapters/out/input/disabled-input-injector.js';
import { FakeWindowSystem, RecordingInputInjector } from '../../bridge/test/fakes.js';
import {
  captureLog,
  countLogged,
  epochClock,
  eventually,
  freePort,
  logged,
  send,
  start,
} from '../../bridge/test/helpers.js';
import { FAKE_SERVICE } from '../../bridge/test/processes.js';
import { SystemClock } from '../../bridge/src/adapters/out/clock/system-clock.js';
import { EXIT, runCli } from '../src/adapters/in/cli/run.js';
import { expectCliOutput } from './cli-output.js';
import {
  BridgeHttpError,
  BridgeUnreachableError,
  IncompatibleBridgeError,
  SpeechTimeoutError,
  SpeechTruncatedError,
} from '../src/domain/errors.js';
import { createClientConfig, SpeechCaptureClient, createKeyWalks } from '../src/main.js';

/** No config file and no SR_SPEECH_URL from the developer's machine. */
const env = { SR_SPEECH_CLIENT_CONFIG: '/nonexistent/client.json' };

/** What the bridge logs at debug when a live feed has started to follow the speech. */
const FOLLOWING = 'speech stream: following';

async function bridge(patch: object = {}, inputInjector?: RecordingInputInjector) {
  const { lines, sinks } = captureLog();
  const b = await start(
    { log: { level: 'debug' }, ...patch },
    { sinks, ...(inputInjector ? { inputInjector } : {}) },
  );
  const url = `http://127.0.0.1:${b.httpPort}`;
  return {
    url,
    lines,
    tcpPort: b.tcpPort,
    say: (...lines: string[]) => send(b.tcpPort, lines.map((l) => `${l}\r\n`).join('')),
    client: (clientName?: string) => new SpeechCaptureClient({ baseUrl: url, env, clientName }),
  };
}

async function cli(args: string[]) {
  let stdout = '';
  let stderr = '';
  const code = await runCli(args, {
    config: createClientConfig(env),
    speech: (url) => new SpeechCaptureClient({ baseUrl: url, env }),
    input: (url) => new SpeechCaptureClient({ baseUrl: url, env }),
    walks: createKeyWalks,
    stdout: (t) => (stdout += t),
    stderr: (t) => (stderr += t),
    version: '0.0.0',
    interrupt: () => new AbortController().signal,
  });
  expectCliOutput(args, stdout);
  return { code, stdout, stderr };
}

/** A server that answers every request with `status` and `body`. */
async function stub(
  status: number,
  body: string,
  headers: Record<string, string> = {},
): Promise<string> {
  const server = http.createServer((_req, res) => {
    res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe('library', () => {
  it('finds speech that arrived before the wait, then only newer speech', async () => {
    const { say, client } = await bridge();
    const sr = client();
    await sr.clear();
    await say('Submit, button', 'Name, edit, blank');
    expect(await sr.waitForOutput('Submit, button')).toMatchObject({ seq: 1, source: 'tcp' });
    expect(sr.cursor()).toBe(1);
    await expect(sr.waitForOutput('Submit', { timeout: 200 })).rejects.toThrow(SpeechTimeoutError);
    expect(await sr.getText()).toBe('Name, edit, blank');
  });

  it('findMarker and --since mark:<label> read after a marker set in another call', async () => {
    const { url, say, client } = await bridge();
    await say('before');
    expect((await cli(['mark', 'step-2', '--url', url])).code).toBe(EXIT.ok);
    await say('after');
    const marker = await client().findMarker('step-2');
    expect(marker).toMatchObject({ kind: 'marker', text: 'step-2', seq: 2 });
    const text = await cli(['text', '--since', 'mark:step-2', '--json', '--url', url]);
    expect(JSON.parse(text.stdout)).toEqual({ text: 'after', truncated: false });
  });

  it('wait-silence --since mark:<label> waits for speech that comes after the call', async () => {
    const { url, lines, say } = await bridge();
    await say('before');
    await cli(['mark', 'save', '--url', url]);
    const args = ['wait-silence', '--since', 'mark:save', '--json', '--url', url];
    expect((await cli([...args, '--first-within', '100'])).stdout).toBe('{"status":"no-speech"}\n');
    const followed = countLogged(lines, FOLLOWING);
    const waiting = cli([...args, '--quiet-for', '100']);
    await logged(lines, FOLLOWING, followed + 1);
    await say('Saved');
    expect(await waiting).toMatchObject({ code: EXIT.ok, stdout: '{"status":"silent"}\n' });
  });

  it("refuses to read speech that was partly dropped from the bridge's full buffer", async () => {
    const { say, client } = await bridge({ buffer: { maxEntries: 3 } });
    const sr = client();
    await say('one', 'two', 'three', 'four', 'five');
    await sr.waitForOutput('five');
    await expect(sr.getText({ since: 0 })).rejects.toBeInstanceOf(SpeechTruncatedError);
    expect(await sr.getText({ since: 0, allowTruncated: true })).toBe('three\nfour\nfive');
  });

  it("says when a wait's speech was dropped from the bridge's full buffer", async () => {
    const { say, client } = await bridge({ buffer: { maxEntries: 3 } });
    const sr = client();
    await say('one', 'two', 'three', 'four', 'five');
    await sr.waitForOutput('five');
    const error = await sr.waitForOutput('never', { since: 0, timeout: 100 }).then(
      () => {
        throw new Error('expected a timeout');
      },
      (e: unknown) => e as SpeechTimeoutError,
    );
    expect(error).toBeInstanceOf(SpeechTimeoutError);
    expect(error.truncated).toBe(true);
    expect(error.entries.map((e) => e.text)).toEqual(['three', 'four', 'five']);
  });

  it('waits on the live feed and keeps the session that was current when it started', async () => {
    const { lines, say, client } = await bridge();
    const sr = client();
    await sr.startSession('one');
    const wait = sr.waitForOutput('Submit', { session: 'current', timeout: 1000 });
    const later = sr.waitForOutput('Submit', { timeout: 1000 });
    await logged(lines, FOLLOWING, 2);
    await client().startSession('two');
    await say('Submit, button');
    expect(await later).toMatchObject({ text: 'Submit, button', sessionId: 2 });
    await expect(wait).rejects.toThrow(SpeechTimeoutError);
  });

  it('marks, sequences, silence and record', async () => {
    const { say, client } = await bridge();
    const sr = client();
    await say('before');
    const marker = await sr.mark('step 1');
    await say('Dialog', 'noise', 'Close, button');
    const found = await sr.waitForSequence([/dialog/i, 'Close'], { since: marker.seq });
    expect(found.map((e) => e.text)).toEqual(['Dialog', 'Close, button']);
    await sr.waitForSilence({ quietFor: 100 });

    const { result, entries, text } = await sr.record(
      async () => {
        await say('Settings, heading level 2');
        return 'done';
      },
      { quietFor: 100 },
    );
    expect(result).toBe('done');
    expect(text).toBe('Settings, heading level 2');
    expect(entries.map((e) => e.text)).toEqual(['Settings, heading level 2']);
  });

  it('says that speech cleared while a recording ran is missing', async () => {
    const { say, client } = await bridge();
    const sr = client();
    const other = client();
    await say('before');
    await sr.waitForOutput('before');
    const recording = await sr.record(async () => {
      await say('lost');
      await other.waitForOutput('lost');
      await other.clear();
      await say('kept');
    });
    expect(recording).toMatchObject({ utterances: ['kept'], truncated: true });
  });

  it('clear resets the cursor while seq goes on', async () => {
    const { say, client } = await bridge();
    const sr = client();
    await say('one', 'two');
    await sr.waitForOutput('two');
    await sr.clear();
    expect(sr.cursor()).toBe(0);
    await say('three');
    expect(await sr.waitForOutput('three')).toMatchObject({ seq: 3 });
  });

  it('reports an unreachable bridge, HTTP errors and an incompatible bridge', async () => {
    const closed = `http://127.0.0.1:${await freePort()}`;
    await expect(new SpeechCaptureClient({ baseUrl: closed, env }).status()).rejects.toThrow(
      BridgeUnreachableError,
    );

    const failing = await stub(500, '{"error":{"code":"INTERNAL","message":"boom"}}');
    await expect(new SpeechCaptureClient({ baseUrl: failing, env }).status()).rejects.toThrow(
      new BridgeHttpError(500, 'INTERNAL', 'boom', { kind: 'failed' }),
    );
    const proxy = await stub(502, 'not json');
    await expect(new SpeechCaptureClient({ baseUrl: proxy, env }).status()).rejects.toMatchObject({
      status: 502,
      code: 'HTTP_ERROR',
    });

    const v2 = await stub(200, JSON.stringify({ entries: [] }), { [API_VERSION_HEADER]: '2.0' });
    await expect(new SpeechCaptureClient({ baseUrl: v2, env }).getSpeech()).rejects.toThrow(
      IncompatibleBridgeError,
    );
  });
});

describe('sessions', () => {
  it('startSession reports the session of another client it replaced', async () => {
    const { client } = await bridge();
    const first = await client('worker 1').startSession('a');
    expect(first).toMatchObject({ client: 'worker 1', replaced: null });
    expect(await client('worker 1').startSession('b')).toMatchObject({ replaced: null });
    const third = await client('worker 2').startSession('c');
    expect(third.replaced).toMatchObject({ name: 'b', client: 'worker 1' });
    const defaultName = await client().startSession('d');
    expect(defaultName.client).toMatch(/ pid \d+$/);
  });

  it('startSession scopes the cursor; entries carry the sessionId; sessions lists them', async () => {
    const { say, client } = await bridge();
    const sr = client();
    await say('earlier test');
    await sr.waitForOutput('earlier');
    const before = (await sr.status()).buffer.lastSeq;
    const session = await sr.startSession('checkout', { run: 'nightly' });
    expect(session).toMatchObject({ name: 'checkout', run: 'nightly', endedAt: null });
    expect(session.startSeq).toBe(before);
    expect(sr.cursor()).toBe(session.startSeq);
    await say('Submit, button');
    expect(await sr.waitForOutput('Submit')).toMatchObject({ sessionId: session.id });
    expect(await sr.getText({ since: 0, session: 'current' })).toBe('Submit, button');
    await sr.endSession();
    expect(await sr.sessions()).toMatchObject({
      currentId: null,
      sessions: [{ id: session.id, entries: 1, endedAt: expect.any(String) as unknown }],
    });
    await expect(sr.getSpeech({ session: 'current' })).rejects.toMatchObject({ status: 404 });
  });

  it('deleteSession deletes an ended session, not the current one', async () => {
    const { say, client } = await bridge();
    const sr = client();
    const first = await sr.startSession('a');
    await say('a1');
    await sr.waitForOutput('a1');
    await expect(sr.deleteSession(first.id)).rejects.toMatchObject({ status: 400 });
    await sr.startSession('b');
    await sr.deleteSession(first.id);
    expect((await sr.sessions()).sessions.map((s) => s.name)).toEqual(['b']);
    expect(await sr.getText({ since: 0 })).toBe('');
    await expect(sr.deleteSession(99)).rejects.toMatchObject({ status: 404 });
  });

  it('clear({ session }) clears the current session or the outside speech, not an ended one', async () => {
    const { say, client } = await bridge();
    const sr = client();
    await say('outside');
    await sr.waitForOutput('outside');
    const session = await sr.startSession('a');
    await say('a1');
    await sr.waitForOutput('a1');
    await sr.clear({ session: 'current' });
    expect(await sr.getText({ since: 0 })).toBe('outside');
    expect((await sr.sessions()).currentId).toBe(session.id);
    await sr.clear({ session: 'none' });
    expect(await sr.getText({ since: 0 })).toBe('');
    await sr.startSession('b');
    await expect(sr.clear({ session: session.id })).rejects.toMatchObject({ status: 400 });
  });

  it('onSpeech reports sessions over SSE', async () => {
    const { client, lines } = await bridge();
    const sr = client();
    await sr.startSession('first');
    const log: string[] = [];
    const followed = countLogged(lines, FOLLOWING);
    const stop = sr.onSpeech(() => undefined, {
      onSession: (s) => log.push(`${s.name} ${s.endedAt === null ? 'started' : 'ended'}`),
    });
    onTestFinished(stop);
    // Only new changes: wait until the bridge follows the feed.
    await logged(lines, FOLLOWING, followed + 1);
    await sr.startSession('next');
    await vi.waitFor(() => expect(log).toEqual(['first ended', 'next started']));
  });
});

describe('onSpeech', () => {
  it('delivers live speech, markers and clears over SSE', async () => {
    const { say, client, tcpPort, lines } = await bridge();
    const sr = client();
    await say('before');
    const log: string[] = [];
    const errors: Error[] = [];
    const followed = countLogged(lines, FOLLOWING);
    const stop = sr.onSpeech((e) => log.push(`${e.seq} ${e.kind} ${e.text}`), {
      includeMarkers: true,
      onClear: () => log.push('clear'),
      onError: (error) => errors.push(error),
    });
    onTestFinished(stop);
    // Only new speech: wait until the bridge follows the feed before speaking.
    await logged(lines, FOLLOWING, followed + 1);
    await say('Submit, button');
    await sr.clear();
    // windows-1252, like the socket voice; the SSE body is UTF-8.
    await send(tcpPort, Buffer.from('Ünïcode, edit\r\n', 'latin1'));
    await vi.waitFor(() =>
      expect(log).toEqual([
        expect.stringMatching(/^\d+ speech Submit, button$/) as unknown,
        'clear',
        expect.stringMatching(/^\d+ speech Ünïcode, edit$/) as unknown,
      ]),
    );
    expect(errors).toEqual([]);
  });

  it('follows a restarted bridge, and says that it is a gap', async () => {
    // The real clock: `seq` starts at the start time, as in production.
    const clock = new SystemClock();
    const port = await freePort();
    const { lines, sinks } = captureLog();
    const first = await start({ http: { port }, log: { level: 'debug' } }, { clock, sinks });
    const sr = new SpeechCaptureClient({ baseUrl: `http://127.0.0.1:${port}`, env });
    const log: string[] = [];
    const errors: Error[] = [];
    let gaps = 0;
    const stop = sr.onSpeech((e) => log.push(e.text), {
      since: 0,
      onError: (error) => errors.push(error),
      onTruncated: () => gaps++,
    });
    onTestFinished(stop);
    await send(first.tcpPort, 'one\r\ntwo\r\n');
    await sr.waitForOutput('two');
    await vi.waitFor(() => expect(log).toEqual(['one', 'two']));

    const session = await sr.startSession('first run');
    const followed = countLogged(lines, FOLLOWING);
    const quiet = sr.waitForSilence({ quietFor: 1500 }).catch((e: unknown) => e);
    await logged(lines, FOLLOWING, followed + 1);

    await first.stop();
    const second = await start({ http: { port } }, { clock });
    await send(second.tcpPort, 'x\r\ny\r\n');
    await vi.waitFor(() => expect(log).toEqual(['one', 'two', 'x', 'y']), { timeout: 5000 });
    expect(gaps).toBeGreaterThan(0);
    expect(await quiet).toBeInstanceOf(Error);
    await expect(sr.getSpeech()).rejects.toThrow(SpeechTruncatedError);
    await expect(sr.getSpeech({ session: session.id })).rejects.toMatchObject({ status: 404 });
    // A match is still found, and moves the cursor into the new run.
    expect((await sr.waitForOutput('x')).text).toBe('x');
  });

  // https://github.com/TimoSto/screenreader-speech-capture/issues/951
  it('matches speech only once after a restart with the clock set back', async () => {
    const port = await freePort();
    const first = await start({ http: { port } }, { clock: new SystemClock() });
    const sr = new SpeechCaptureClient({ baseUrl: `http://127.0.0.1:${port}`, env });
    await send(first.tcpPort, 'before\r\n');
    await sr.waitForOutput('before');

    await first.stop();
    // The clock is behind now, so the new run's `seq` is far below the client's cursor.
    const second = await start({ http: { port } }, { clock: epochClock() });
    await send(second.tcpPort, 'Saved\r\n');
    expect((await sr.waitForOutput('Saved')).text).toBe('Saved');

    // Nothing was said since: the same entry must not match again.
    await expect(sr.waitForOutput('Saved', { timeout: 300 })).rejects.toThrow(SpeechTimeoutError);
  });
});

describe('input without an answer', () => {
  const press = (url: string) =>
    new SpeechCaptureClient({ baseUrl: url, env }).pressKeys('a').catch((e: unknown) => e);

  it('may have been sent when the connection drops after the request', async () => {
    // Not a bridge: nothing can type.
    const server = http.createServer((req) => req.on('data', () => req.socket.destroy()));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())));
    const { port } = server.address() as AddressInfo;
    expect(await press(`http://127.0.0.1:${port}`)).toMatchObject({
      name: 'BridgeUnreachableError',
      inputMayHaveBeenSent: true,
    });
  });

  it('was not sent when nothing listens', async () => {
    expect(await press(`http://127.0.0.1:${await freePort()}`)).toMatchObject({
      name: 'BridgeUnreachableError',
      inputMayHaveBeenSent: false,
    });
  });
});

describe('a bridge that stops', () => {
  it('fails the waits that are running instead of reporting silence', async () => {
    const { lines, sinks } = captureLog();
    const b = await start({ log: { level: 'debug' } }, { sinks });
    const url = `http://127.0.0.1:${b.httpPort}`;
    const sr = new SpeechCaptureClient({ baseUrl: url, env });
    const waits = [
      sr.waitForSilence({ quietFor: 1500 }),
      sr.waitForOutput('never', { timeout: 1500 }),
      sr.record(() => undefined, { firstWithin: 1500 }),
    ].map((wait) => expect(wait).rejects.toThrow(BridgeUnreachableError));
    const commands = [
      cli(['wait-silence', '--quiet-for', '1500', '--json', '--url', url]),
      cli(['wait', 'never', '--timeout', '1500', '--json', '--url', url]),
    ];
    await logged(lines, FOLLOWING, waits.length + commands.length);
    // The helper's `afterEach` stops it a second time, which does nothing.
    await b.stop();
    await Promise.all(waits);
    for (const command of await Promise.all(commands)) {
      expect(command.code).toBe(EXIT.bridge);
    }
  });
});

describe('native input', () => {
  it('sends clicks and keys, and focuses a page from its geometry', async () => {
    const injector = new RecordingInputInjector();
    const { client } = await bridge({}, injector);
    const speech = client();
    await speech.click({ x: 640, y: 12 });
    await speech.pressKeys(['Insert+T', 'h'], { delay: 0 });
    const page = {
      evaluate: () =>
        Promise.resolve({
          screenX: 100,
          screenY: 50,
          outerWidth: 1000,
          outerHeight: 800,
          innerWidth: 984,
          innerHeight: 700,
          devicePixelRatio: 1,
        }),
    };
    await speech.setFocus(page);
    expect(injector.calls).toEqual([
      'click left 640,12',
      'down insert',
      'tap t',
      'up insert',
      'up insert',
      'tap h',
      'click left 600,62',
    ]);
  });

  it('rejects with INPUT_DISABLED when the bridge has no native input', async () => {
    const b = await start({}, { inputInjector: new DisabledInputInjector('no robotjs') });
    const speech = new SpeechCaptureClient({ baseUrl: `http://127.0.0.1:${b.httpPort}`, env });
    await expect(speech.pressKeys('a')).rejects.toMatchObject({
      status: 409,
      code: 'INPUT_DISABLED',
    });
  });

  it('click and press work from the CLI', async () => {
    const injector = new RecordingInputInjector();
    const { url } = await bridge({}, injector);
    expect((await cli(['click', '--x', '5', '--y', '6', '--url', url])).code).toBe(EXIT.ok);
    expect((await cli(['press', 'Control+Home', 'h', '--json', '--url', url])).stdout).toBe(
      '{"pressed":true}\n',
    );
    expect(injector.calls).toEqual([
      'click left 5,6',
      'down control',
      'tap home',
      'up control',
      'up control',
      'tap h',
    ]);
  });

  it('recordKeys and press --capture get the speech the bridge captured', async () => {
    const injector = new RecordingInputInjector();
    const { url, client, say } = await bridge({}, injector);
    await say('before');
    // The screen reader answers the key while the bridge captures.
    const tap = injector.keyTap.bind(injector);
    injector.keyTap = (key) => {
      void say(`pressed ${key}`);
      return tap(key);
    };
    const sr = client();
    const recording = await sr.recordKeys('h', { quietFor: 100 });
    expect(recording.entries.map((e) => e.text)).toEqual(['pressed h']);
    expect(recording.text).toBe('pressed h');
    expect(recording.truncated).toBe(false);
    // The recording consumed its speech: a later wait of the same client can't match it.
    await expect(sr.waitForOutput('pressed h', { timeout: 100 })).rejects.toThrow(
      'No speech matched',
    );

    const result = await cli([
      'press',
      'k',
      '--capture',
      '--quiet-for',
      '100',
      '--json',
      '--url',
      url,
    ]);
    expect(result.code).toBe(EXIT.ok);
    expect(JSON.parse(result.stdout)).toMatchObject({
      pressed: true,
      status: 'silent',
      entries: [{ text: 'pressed k' }],
      // The marker of `k`, after `before`, the marker of `h` and `pressed h`: a `--since` for
      // whatever comes late.
      startSeq: 4,
    });
  });

  it('names the window in front, from the bridge to the CLI', async () => {
    const windows = new FakeWindowSystem();
    windows.addWindow(42, 'Shop - Chromium');
    const b = await start({}, { windowSystem: windows });
    const url = `http://127.0.0.1:${b.httpPort}`;
    const window = { title: 'Shop - Chromium', pid: 42 };
    const sr = new SpeechCaptureClient({ baseUrl: url, env });
    expect(await sr.pressKeys('a')).toEqual({ window });
    expect(await sr.recordClick({ x: 1, y: 2 }, { firstWithin: 0 })).toMatchObject({ window });
    const result = await cli(['press', 'a', '--json', '--url', url]);
    expect(JSON.parse(result.stdout)).toEqual({ pressed: true, window });
  });

  it("focus brings the Playwright server's browser to the front", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sr-focus-'));
    onTestFinished(() => rm(dir, { recursive: true, force: true }));
    const pidFile = path.join(dir, 'service.pid');
    const windows = new FakeWindowSystem();
    const b = await start(
      { playwright: { enabled: true, port: await freePort() } },
      {
        windowSystem: windows,
        playwrightLaunch: ({ port }: { port: number }) =>
          Promise.resolve({
            command: process.execPath,
            args: [FAKE_SERVICE, '--port', String(port), '--pid', pidFile],
          }),
      },
    );
    const url = `http://127.0.0.1:${b.httpPort}`;
    const sr = new SpeechCaptureClient({ baseUrl: url, env });
    await eventually(
      () => sr.status(),
      (status) => status.playwright.state === 'running',
    );
    const pid = Number(await readFile(pidFile, 'utf8'));
    windows.addWindow(pid, 'Shop - Chromium');

    const result = await cli(['focus', '--json', '--url', url]);
    expect(result.code).toBe(EXIT.ok);
    expect(JSON.parse(result.stdout)).toEqual({
      focused: true,
      window: { title: 'Shop - Chromium', pid },
    });
    expect(windows.focused).toHaveLength(1);
  });

  it('the CLI exits 2 on INPUT_DISABLED', async () => {
    const b = await start({}, { inputInjector: new DisabledInputInjector('no robotjs') });
    const url = `http://127.0.0.1:${b.httpPort}`;
    const result = await cli(['press', 'a', '--url', url]);
    expect(result.code).toBe(EXIT.bridge);
    expect(result.stderr).toContain('Native input is not available');
  });
});

describe('CLI', () => {
  it('tail --json prints live events until interrupted', async () => {
    const { url, say } = await bridge();
    await say('old');
    const controller = new AbortController();
    let stdout = '';
    const done = runCli(['tail', '--json', '--since', '0', '--url', url], {
      config: createClientConfig(env),
      speech: (u) => new SpeechCaptureClient({ baseUrl: u, env }),
      input: (u) => new SpeechCaptureClient({ baseUrl: u, env }),
      walks: createKeyWalks,
      stdout: (t) => (stdout += t),
      stderr: () => undefined,
      version: '0.0.0',
      interrupt: () => controller.signal,
    });
    await vi.waitFor(() => expect(stdout).toContain('old'));
    await say('new');
    await vi.waitFor(() => expect(stdout).toContain('new'));
    controller.abort();
    expect(await done).toBe(EXIT.ok);
    expect(
      stdout
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l) as unknown),
    ).toEqual([
      { type: 'entry', entry: expect.objectContaining({ seq: 1, text: 'old' }) as unknown },
      { type: 'entry', entry: expect.objectContaining({ seq: 2, text: 'new' }) as unknown },
    ]);
  });

  it('mark → speech → wait --since → text, with exit codes', async () => {
    const { url, say } = await bridge();
    await say('old');
    const mark = await cli(['mark', 'step-1', '--url', url]);
    expect(mark.code).toBe(EXIT.ok);
    // `#<seq> [marker] step-1`: --since takes the `#<seq>` as printed.
    expect(mark.stdout).toMatch(/^#\d+ \[marker\] step-1\n$/);
    const seq = mark.stdout.split(' ')[0]!;
    await say('Submit, button');

    const found = await cli([
      'wait',
      'submit',
      '--normalize',
      '--since',
      seq,
      '--json',
      '--url',
      url,
    ]);
    expect(found.code).toBe(EXIT.ok);
    expect(JSON.parse(found.stdout)).toMatchObject({
      status: 'matched',
      entry: { text: 'Submit, button' },
    });
    expect((await cli(['text', '--since', seq, '--url', url])).stdout).toBe('Submit, button\n');
    expect((await cli(['wait', 'nope', '--timeout', '200', '--url', url])).code).toBe(EXIT.timeout);
    expect((await cli(['status', '--url', url])).stdout).toContain('ready');
  });

  it('session start → speech, text and wait read only the current session', async () => {
    const { url, say } = await bridge();
    await say('old');
    const started = await cli(['session', 'start', 'agent task', '--url', url]);
    expect(started.code).toBe(EXIT.ok);
    const id = started.stdout.trim();
    await say('Submit, button');
    expect((await cli(['text', '--url', url])).stdout).toBe('Submit, button\n');
    expect((await cli(['text', '--all', '--url', url])).stdout).toBe('old\nSubmit, button\n');
    expect((await cli(['wait', 'old', '--timeout', '200', '--url', url])).code).toBe(EXIT.timeout);
    expect((await cli(['wait', 'Submit', '--url', url])).code).toBe(EXIT.ok);
    expect((await cli(['session', 'list', '--url', url])).stdout).toBe(
      `#${id} agent task: current, 1 entry, seq 2-2\n`,
    );
    expect((await cli(['session', 'end', '--url', url])).code).toBe(EXIT.ok);
    expect((await cli(['speech', '--session', id, '--url', url])).stdout).toBe(
      '#2 Submit, button\n',
    );
    expect((await cli(['speech', '--session', '99', '--url', url])).code).toBe(EXIT.bridge);
  });

  it('exits 2 when the bridge is not reachable', async () => {
    const result = await cli(['status', '--url', `http://127.0.0.1:${await freePort()}`]);
    expect(result.code).toBe(EXIT.bridge);
    expect(result.stderr).toContain('ECONNREFUSED');
  });
});
