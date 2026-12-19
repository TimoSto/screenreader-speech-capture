import net from 'node:net';
import { afterEach, expect, it } from 'vitest';
import { FakeClock, MemoryLogger } from '../../../../test/fakes.js';
import type { CapturedSpeech } from '../../../application/ports/in/record-speech.js';
import { ConnectionState } from '../../../domain/connection-state.js';
import { PortUnavailableError } from '../../../application/ports/out/listener.js';
import { TcpListener, type TcpSettings } from './tcp-listener.js';

const settings = (overrides: Partial<TcpSettings> = {}): TcpSettings => ({
  host: '127.0.0.1',
  port: 0,
  encoding: 'utf-8',
  maxLineBytes: 65536,
  ...overrides,
});

const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0)) await close();
});

function listener() {
  const recorded: CapturedSpeech[] = [];
  const state = new ConnectionState(() => new Date(0));
  const logger = new MemoryLogger();
  const clock = new FakeClock();
  const tcp = new TcpListener(
    { record: (speech) => void recorded.push(speech) },
    state,
    logger,
    clock,
  );
  cleanup.push(() => tcp.stop());
  return { tcp, recorded, state, logger, clock };
}

/** Connects to `port`; resolves once the connection is open, `closed` once it ends. */
async function connect(port: number) {
  const socket = net.connect(port, '127.0.0.1');
  const closed = new Promise<void>((resolve) => socket.on('close', () => resolve()));
  socket.on('error', () => {});
  await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
  cleanup.push(() => Promise.resolve(socket.destroy()));
  return { socket, closed };
}

/** A port held by another server. */
async function busyPort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  cleanup.push(() => new Promise((resolve) => server.close(resolve)));
  return (server.address() as net.AddressInfo).port;
}

it('refuses a second start', async () => {
  const { tcp } = listener();
  await tcp.start(settings());
  await expect(tcp.start(settings())).rejects.toThrow('already running');
});

it('stop() closes the open connections and reports the listener as not listening', async () => {
  const { tcp, state } = listener();
  const port = await tcp.start(settings());
  const { closed } = await connect(port);
  await tcp.stop();
  await closed;
  expect(state.connectionStatus().listener).toMatchObject({ listening: false, port });
});

it('decodes with the configured encoding', async () => {
  const { tcp, recorded } = listener();
  const port = await tcp.start(settings({ encoding: 'windows-1252' }));
  const { socket } = await connect(port);
  socket.end(Buffer.from([0x4d, 0xe4, 0x72, 0x7a, 0x0d, 0x0a]));
  await expect.poll(() => recorded.map((speech) => speech.text)).toEqual(['März']);
});

it('rejects a port that is in use', async () => {
  const { tcp } = listener();
  await expect(tcp.start(settings({ port: await busyPort() }))).rejects.toBeInstanceOf(
    PortUnavailableError,
  );
});

it('closes a connection that sends an HTTP request and records nothing of it', async () => {
  const { tcp, recorded, logger } = listener();
  const port = await tcp.start(settings());
  const { socket, closed } = await connect(port);
  socket.write('POST / HTTP/1.1\r\nHost: x\r\nContent-Length: 8\r\n\r\ninjected');
  await closed;
  expect(recorded).toEqual([]);
  expect(logger.lines.filter((line) => line.startsWith('warn'))).toHaveLength(1);
});

it('warns once per address and minute about rejected connections', async () => {
  const { tcp, logger, clock } = listener();
  const port = await tcp.start(settings());
  const rejectOne = async () => {
    const { socket, closed } = await connect(port);
    socket.write('GET / HTTP/1.1\r\n\r\n');
    await closed;
  };
  const warnings = () => logger.lines.filter((line) => line.startsWith('warn')).length;

  await rejectOne();
  await rejectOne();
  expect(warnings()).toBe(1);

  await clock.advance(60_000);
  await rejectOne();
  expect(warnings()).toBe(2);
});

it('closes a connection that starts with a TLS handshake', async () => {
  const { tcp, recorded } = listener();
  const port = await tcp.start(settings());
  const { socket, closed } = await connect(port);
  socket.write(Buffer.from([0x16, 0x03, 0x01, 0x00, 0x05, 0x01, 0x00, 0x00, 0x01, 0x00, 0x0a]));
  await closed;
  expect(recorded).toEqual([]);
});
