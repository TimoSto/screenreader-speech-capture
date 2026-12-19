import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryLogger } from '../../../../../test/fakes.js';
import type {
  ManageSpeech,
  WatchEvent,
  WatchListener,
} from '../../../../application/ports/in/manage-speech.js';
import { HttpServer } from '../http-server.js';

// The routes are covered by the integration tests (test/http-api.test.ts). Here: an SSE stream whose
// listener throws, which no real entry causes.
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

async function openStream(watch: ManageSpeech['watch']) {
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
});
