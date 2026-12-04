import net from 'node:net';
import { describe, expect, it } from 'vitest';
import { eventually, send, start, captureLog } from './helpers.js';

describe('TCP capture (real socket)', () => {
  it('records what a socket voice sends', async () => {
    const bridge = await start();
    await send(bridge.tcpPort, 'voice=dev\r\nSubmit, button\r\n', 'Edit, Name, ', 'blank\r\n');

    const entries = await eventually(
      () => bridge.speech.list({ since: 0, limit: 10 }).entries,
      (list) => list.length === 2,
    );
    expect(entries.map((e) => [e.text, e.voice])).toEqual([
      ['Submit, button', 'dev'],
      ['Edit, Name, blank', 'dev'],
    ]);
    expect(entries[0]!.connectionId).toBe(entries[1]!.connectionId);
  });

  it('decodes with the configured encoding and accepts parallel connections', async () => {
    const bridge = await start({ tcp: { encoding: 'windows-1252' } });
    await Promise.all([
      send(bridge.tcpPort, Buffer.from([0x4d, 0xe4, 0x72, 0x7a, 0x0d, 0x0a])),
      send(bridge.tcpPort, 'voice=b\r\nother\r\n'),
    ]);
    const entries = await eventually(
      () => bridge.speech.list({ since: 0, limit: 10 }).entries,
      (list) => list.length === 2,
    );
    expect(entries.map((e) => e.text).sort()).toEqual(['März', 'other']);
    expect(new Set(entries.map((e) => e.connectionId)).size).toBe(2);
  });

  it('keeps the speech text off the console but writes it to the file sink', async () => {
    const screen = captureLog();
    const file = captureLog({ speech: true });
    const sinks = [...screen.sinks, ...file.sinks];
    const bridge = await start({ log: { level: 'debug' } }, { sinks });

    await send(bridge.tcpPort, 'Hello\r\n');
    await eventually(
      () => file.lines,
      (lines) => lines.some((line) => line.includes('Hello')),
    );
    expect(file.lines.some((line) => line.endsWith('DEBUG #1 (connection 1) Hello'))).toBe(true);
    expect(screen.lines.filter((line) => line.includes('Hello'))).toEqual([]);
    expect(screen.lines.some((line) => line.includes('connection 1 opened'))).toBe(true);
  });

  it('reports the listener and stops it on shutdown', async () => {
    const bridge = await start();
    expect(bridge.capture.captureStatus().listener).toEqual({
      listening: true,
      host: '127.0.0.1',
      port: bridge.tcpPort,
      encoding: 'windows-1252',
    });
    await bridge.stop();
    expect(bridge.capture.captureStatus().listener).toMatchObject({ listening: false });
  });

  it('stops once when stop() is called twice, logging the reason', async () => {
    const { lines, sinks } = captureLog();
    const bridge = await start({}, { sinks });

    const first = bridge.stop('SIGTERM');
    expect(bridge.stop()).toBe(first);
    await first;
    const bridgeLines = lines.filter((line) => line.startsWith('[bridge]'));
    expect(bridgeLines.filter((line) => line.endsWith('INFO  stopping (SIGTERM)'))).toHaveLength(1);
    expect(bridgeLines.filter((line) => line.endsWith('INFO  stopped'))).toHaveLength(1);
  });

  it('lists open connections and forgets closed ones', async () => {
    const bridge = await start();
    const socket = net.connect(bridge.tcpPort, '127.0.0.1');
    socket.write('voice=open\r\n');
    const open = await eventually(
      () => bridge.capture.captureStatus().connections,
      (list) => list[0]?.voice === 'open',
    );
    expect(open).toMatchObject([{ id: 1, voice: 'open' }]);
    expect(open[0]!.connectedAt).toBeInstanceOf(Date);
    socket.end();
    await eventually(
      () => bridge.capture.captureStatus().connections,
      (list) => list.length === 0,
    );
    expect(bridge.capture.captureStatus().connections).toEqual([]);
  });

  it('fails to start when the port is in use', async () => {
    const first = await start();
    await expect(start({ tcp: { port: first.tcpPort } })).rejects.toThrow(/already in use/);
  });
});
