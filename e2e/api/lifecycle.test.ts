import { once } from 'node:events';
import fs from 'node:fs/promises';
import net from 'node:net';
import { API_PREFIX } from '@screenreader-speech-capture/shared';
import { expect, it } from 'vitest';
import { runBridge } from '../support/bridge-process.js';
import { speak } from '../support/voice.js';
import {
  expectError,
  getSpeech,
  openSpeechStream,
  restartTestBridge,
  startSession,
  startTestBridge,
  waitForLog,
  waitForSpeech,
} from './helpers.js';

const SPOKEN = 'a line of speech';

// Windows has no SIGTERM: there the bridge gets Ctrl+Break (`graceful`), which it logs as SIGBREAK.
const SHUTDOWN_SIGNAL = process.platform === 'win32' ? 'SIGBREAK' : 'SIGTERM';

it(`${SHUTDOWN_SIGNAL} answers a pending wait with 503, ends streams, closes both ports and exits with 0`, async () => {
  const bridge = await startTestBridge({ args: ['--log-level', 'debug'], graceful: true });
  const stream = await openSpeechStream(bridge);
  await stream.next(); // position
  const wait = `${bridge.url}${API_PREFIX}/speech/wait?contains=never&timeoutMs=60000`;
  const pending = fetch(wait);
  await waitForLog(bridge, 'speech wait: waiting');

  const terminated = bridge.terminate();
  // A reset instead of the 503 is a bridge that did not shut down gracefully: say what it said.
  const response = await pending.catch(async (error: unknown) => {
    const { code, stdout, stderr } = await terminated;
    const log = await fs.readFile(bridge.logFile, 'utf8').catch(() => '');
    throw new Error(
      `${String(error)}: exit ${code}\nstdout:\n${stdout}\nstderr:\n${stderr}\nlog:\n${log}`,
    );
  });
  const { code } = await terminated;

  await expectError(response, 503, 'SERVICE_UNAVAILABLE');
  await expect(stream.next()).rejects.toThrow('The event stream ended');
  expect(code).toBe(0);
  for (const port of [bridge.tcpPort, Number(new URL(bridge.url).port)]) {
    const connected = once(net.connect(port, '127.0.0.1'), 'connect');
    await expect(connected).rejects.toMatchObject({ code: 'ECONNREFUSED' });
  }
  const log = await fs.readFile(bridge.logFile, 'utf8');
  expect(log).toContain(`stopping (${SHUTDOWN_SIGNAL})`);
  expect(log).toContain('stopped');
});

it('goes on without its console when the reader of its output is gone', async () => {
  const bridge = await startTestBridge({ args: ['--log-level', 'debug'] });
  await speak(bridge.tcpPort, ['before']);
  await waitForSpeech(bridge, 'before');

  bridge.closeOutput();
  await speak(bridge.tcpPort, ['after']);
  const { entries } = await waitForSpeech(bridge, 'after');
  await waitForLog(bridge, 'console output closed');
  const { code } = await bridge.terminate();

  expect(entries.map((entry) => entry.text)).toEqual(['before', 'after']);
  const log = await fs.readFile(bridge.logFile, 'utf8');
  expect(log.match(/console output closed/g)).toHaveLength(1);
  expect(log).not.toContain('uncaught exception');
  // Without `graceful`, which would close the output of its host instead, Windows kills the bridge.
  if (process.platform !== 'win32') {
    expect(code).toBe(0);
    expect(log).toContain('stopped');
  }
});

it('after a restart, seq and session ids go on rising and old ones are recognised', async () => {
  const bridge = await startTestBridge();
  const oldSession = await startSession(bridge, 'before');
  await speak(bridge.tcpPort, ['before']);
  const [old] = (await waitForSpeech(bridge, 'before')).entries;

  const restarted = await restartTestBridge(bridge);
  await speak(restarted.tcpPort, ['after']);
  const [entry] = (await waitForSpeech(restarted, 'after')).entries;
  const session = await startSession(restarted, 'after');

  expect(entry!.seq).toBeGreaterThan(old!.seq);
  expect(session.id).toBeGreaterThan(oldSession.id);
  expect(await getSpeech(restarted, `since=${old!.seq}`)).toMatchObject({
    truncated: true,
    entries: [entry],
  });
  const stream = await openSpeechStream(restarted, { lastEventId: old!.seq });
  expect(await stream.take(2)).toEqual([
    { event: 'truncated', id: undefined, data: {} },
    { event: 'entry', id: entry!.seq, data: entry },
  ]);
  const url = `${restarted.url}${API_PREFIX}/speech?session=${oldSession.id}`;
  await expectError(await fetch(url), 404, 'NOT_FOUND');
});

it('a start on a port in use exits with 1 and says why on stderr', async () => {
  const bridge = await startTestBridge();
  const busy = [
    ['--tcp-port', String(bridge.tcpPort)],
    ['--http-port', new URL(bridge.url).port],
  ] as const;

  for (const [flag, port] of busy) {
    // The last of two same flags wins over the harness's free port.
    const { code, stderr } = await runBridge({ args: [flag, port] });

    expect(code, flag).toBe(1);
    expect(stderr, flag).toContain('failed to start');
    expect(stderr, flag).toContain(`:${port}: the port is already in use`);
  }
});

it('a start on a host that cannot be bound exits with 1 when a flag sets it', async () => {
  const { code, stderr } = await runBridge({ args: ['--tcp-host', '203.0.113.9'] });

  expect(code).toBe(1);
  expect(stderr).toContain('Cannot listen on 203.0.113.9');
});

it('an unknown flag exits with 2 and says why on stderr', async () => {
  const { code, stderr } = await runBridge({ args: ['--no-such-flag'] });

  expect(code).toBe(2);
  expect(stderr).toContain('--no-such-flag');
  expect(stderr).toContain('Run with --help');
});

it('--help and --version print their text and exit with 0', async () => {
  const help = await runBridge({ args: ['--help'] });
  const version = await runBridge({ args: ['--version'] });

  expect(help).toMatchObject({ code: 0, stderr: '' });
  expect(help.stdout).toContain('--tcp-port');
  expect(help.stdout).toContain('--version');
  expect(version).toMatchObject({ code: 0, stderr: '' });
  expect(version.stdout).toMatch(/^\d+\.\d+\.\d+\S*\n$/);
});

it('at debug, the speech goes to the --bridge-log file and not to the console', async () => {
  const bridge = await startTestBridge({ args: ['--log-level', 'debug'] });
  await speak(bridge.tcpPort, [SPOKEN]);
  await waitForSpeech(bridge, SPOKEN);

  // Ended first: all of its output is there then.
  const { stdout, stderr } = await bridge.terminate();

  expect(await fs.readFile(bridge.logFile, 'utf8')).toContain(`(connection 1) ${SPOKEN}`);
  // Other debug lines do reach the console.
  expect(stdout).toContain('listening on');
  expect(stdout + stderr).not.toContain(SPOKEN);
});

it('--console-speech also writes the speech to the console', async () => {
  const bridge = await startTestBridge({ args: ['--log-level', 'debug', '--console-speech'] });
  await speak(bridge.tcpPort, [SPOKEN]);
  await waitForSpeech(bridge, SPOKEN);

  const { stdout } = await bridge.terminate();

  expect(stdout).toContain(`(connection 1) ${SPOKEN}`);
  expect(await fs.readFile(bridge.logFile, 'utf8')).toContain(`(connection 1) ${SPOKEN}`);
});
