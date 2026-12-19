import type http from 'node:http';

export interface SseSettings {
  /** Interval of the `: ping` comment. */
  pingMs: number;
  /**
   * A stream whose client stops reading is closed when a frame is to be sent while more than
   * this many bytes still wait in its buffer, so a stalled client can't make the bridge buffer
   * speech without limit. The client reconnects with `Last-Event-ID` and gets the missed entries
   * from the speech buffer. A larger frame doesn't count while it is being sent: closed for its
   * size, it would be cut off again in every replay.
   */
  maxBufferedBytes: number;
}

export interface SseStream {
  /** Writes one frame. Does nothing once the stream has ended. */
  send(frame: string): void;
  /** `false` once the stream has ended: frames for it needn't be built. */
  readonly open: boolean;
  /**
   * For a replay, after each frame: a promise to wait for before the next one, `undefined` to go
   * on. It waits while the client hasn't read what was written (backpressure). Letting other work
   * run is the application's job (`followLog`). Once the stream has ended, it resolves when
   * `onClose` has run.
   */
  pace(): Promise<void> | undefined;
}

/** The open Server-Sent Events responses: starts them, pings them and ends them on shutdown. */
export class SseHub {
  readonly #streams = new Set<http.ServerResponse>();

  readonly #settings: SseSettings;

  constructor(settings: SseSettings) {
    this.#settings = settings;
  }

  /** Starts the SSE response on `res`. `onClose` runs once when the stream ends. */
  open(res: http.ServerResponse, onClose: () => void): SseStream {
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });
    res.flushHeaders();

    const isOpen = () => !res.destroyed && !res.writableEnded;
    const max = this.#settings.maxBufferedBytes;
    // Size of the largest frame over `max` that may still be in the buffer. Without it, whatever
    // follows such a frame at once would close the stream of a client that is reading.
    let oversize = 0;
    const send = (frame: string) => {
      if (!isOpen()) return;
      if (res.writableLength <= max) oversize = 0;
      if (res.writableLength > max + oversize) {
        res.destroy();
        return;
      }
      res.write(frame);
      const bytes = Buffer.byteLength(frame);
      if (bytes > max) oversize = Math.max(oversize, bytes);
    };
    const ping = setInterval(() => send(': ping\n\n'), this.#settings.pingMs);
    ping.unref();
    this.#streams.add(res);
    // Resolves after `onClose`, so a replay waiting on it finds its watch stopped.
    let markClosed!: () => void;
    const closed = new Promise<void>((resolve) => (markClosed = resolve));
    res.once('close', () => {
      clearInterval(ping);
      this.#streams.delete(res);
      onClose();
      markClosed();
    });

    const pace = (): Promise<void> | undefined => {
      if (!isOpen()) return closed;
      if (res.writableNeedDrain) {
        const drained = new Promise<void>((resolve) => res.once('drain', () => resolve()));
        return Promise.race([drained, closed]);
      }
      return undefined;
    };
    return {
      send,
      get open() {
        return isOpen();
      },
      pace,
    };
  }

  close(): void {
    for (const res of this.#streams) res.end();
  }
}
