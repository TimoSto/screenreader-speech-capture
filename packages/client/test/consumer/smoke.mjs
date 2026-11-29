// Runs the installed client (library and CLI) against a running bridge, on the Node versions the
// package accepts. Speech comes in like from the socket voice. No native input.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { SpeechCaptureClient } from '@screenreader-speech-capture/client';

const url = process.env.SMOKE_URL ?? 'http://127.0.0.1:5151';
const tcpPort = Number(process.env.SMOKE_TCP_PORT ?? 4449);

const sr = new SpeechCaptureClient({ baseUrl: url, env: {} });
await sr.waitForReady({ timeout: 30_000 });
const voice = net.connect(tcpPort, '127.0.0.1');
const say = (text) => voice.write(`${text}\r\n`);
await sr.startSession('smoke');

// Said after the wait has started, so it arrives over the live feed.
const found = sr.waitForOutput('hello', { timeout: 10_000 });
await sleep(500);
say('hello');
assert.equal((await found).text, 'hello');

const reason = new Error('given up');
const controller = new AbortController();
const cancelled = sr.waitForOutput('never', { timeout: 60_000, signal: controller.signal });
await sleep(500);
controller.abort(reason);
await assert.rejects(cancelled, reason);

const recording = await sr.record(() => say('world'));
assert.deepEqual(
  recording.entries.map((e) => e.text),
  ['world'],
);

const heard = [];
const stop = sr.onSpeech((entry) => heard.push(entry.text), { since: 0 });
while (heard.length < 2) await sleep(50);
stop();
assert.deepEqual(heard.slice(-2), ['hello', 'world']);
await sr.endSession();
voice.end();

const entry = new URL(import.meta.resolve('@screenreader-speech-capture/client'));
const cli = fileURLToPath(new URL('cli.mjs', entry));
const run = async (...args) =>
  JSON.parse((await promisify(execFile)(process.execPath, [cli, ...args, '--json'])).stdout);
assert.ok((await run('--help')).commands.length > 0);
assert.match((await run('text', '--all', '--url', url)).text, /hello\nworld/);

console.log(`The client works on Node ${process.version}.`);
