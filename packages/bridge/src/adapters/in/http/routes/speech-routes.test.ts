import net from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryLogger } from '../../../../../test/fakes.js';
import type {
  ManageSpeech,
  WatchEvent,
  WatchListener,
} from '../../../../application/ports/in/manage-speech.js';
import { HttpServer } from '../http-server.js';

// The routes are covered by the integration tests (test/http-api.test.ts). Here: an SSE stream whose
// listener throws, which no real entry causes, and one requested while the server stops.
const unused = {} as never;
const servers: HttpServer[] = [];
afterEach(() => Promise.all(servers.splice(0).map((s) => s.stop())));

/** An entry no frame can be built for: its date is invalid. */
const broken: WatchEvent = {
  type: 'entry',
  entry: {
    seq: 1,
    kind: 'speech',
    text: 'x',
    receivedAt: new Date(Number.NaN),
    receivedTick: 0,
    source: 'tcp',
    voice: null,
    connectionId: 1,
    sessionId: null,
    level: 'info',
  },
};

async function startServer(watch: ManageSpeech['watch']) {
  const logger = new MemoryLogger();
  const http = new HttpServer({
    speech: { watch } as ManageSpeech,
    waits: unused,
    status: unused,
    config: unused,
    sessions: unused,
    input: unused,
    captures: unused,
    focus: unused,
    logger,
  });
  servers.push(http);
  const port = await http.start({ host: '127.0.0.1', port: 0, allowedHosts: [] });
  return { http, port, logger };
}

async function openStream(watch: ManageSpeech['watch']) {
  const { port, logger } = await startServer(watch);
  const res = await fetch(`http://127.0.0.1:${port}/api/v1/speech/stream`);
  return { res, logger };
}

describe('GET /speech/stream', () => {
  // Vitest fails the run on an uncaught exception, which would end the bridge.
  it('closes the connection when the first replayed entry fails', async () => {
    const { res, logger } = await openStream((_since, listener) => {
      listener(broken);
      return () => undefined;
    });
    await expect(res.text()).rejects.toThrow();
    expect(logger.lines.join('\n')).toContain('error internal error: RangeError');
  });

  it('closes the connection and stops watching when a live entry fails', async () => {
    const unwatch = vi.fn();
    let live: { listener: WatchListener; onError: (error: unknown) => void } | undefined;
    const { res, logger } = await openStream((_since, listener, options) => {
      listener({ type: 'position', seq: 0 });
      live = { listener, onError: (error) => options?.onError?.(error) };
      return unwatch;
    });
    // What `followLog` does with a listener that throws.
    try {
      live?.listener(broken);
    } catch (error) {
      live?.onError(error);
    }
    await expect(res.text()).rejects.toThrow();
    await vi.waitFor(() => expect(unwatch).toHaveBeenCalledOnce());
    expect(logger.lines.join('\n')).toContain('error SSE stream failed: RangeError');
  });

  it('refuses a stream requested while the server stops, without waiting to be cut off', async () => {
    const watch = vi.fn<ManageSpeech['watch']>((_since, listener) => {
      listener({ type: 'position', seq: 0 });
      return () => undefined;
    });
    const { http, port } = await startServer(watch);
    // A first answer shows that the server has the connection; the next request has begun when the
    // server stops, so its connection isn't idle and stays open.
    const client = net.connect(port, '127.0.0.1');
    let raw = '';
    client.on('data', (chunk) => (raw += String(chunk)));
    const ended = new Promise<void>((resolve, reject) => {
      client.once('end', resolve);
      client.once('error', reject);
    });
    client.write(
      'GET /api/v1/nope HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\nGET /api/v1/speech/stream HTTP/1.1\r\n',
    );
    await vi.waitFor(() => expect(raw).toContain('HTTP/1.1 404'));

    const started = performance.now();
    const stopped = http.stop();
    client.write('Host: 127.0.0.1\r\n\r\n');
    await ended;
    await stopped;

    expect(raw).toContain('HTTP/1.1 503');
    expect(raw).toContain('SERVICE_UNAVAILABLE');
    // The grace period for open requests is 1 s.
    expect(performance.now() - started).toBeLessThan(500);
    expect(watch).not.toHaveBeenCalled();
  });
});
