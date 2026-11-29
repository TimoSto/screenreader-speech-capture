const EVENT_TIMEOUT_MS = 5_000;

export interface SseEvent {
  /** The `event:` field. */
  event: string;
  /** The `id:` field, `undefined` if the event has none. */
  id: string | undefined;
  /** The `data:` field as sent. */
  data: string;
}

export interface SseStream {
  /** The answer's status and headers. */
  readonly response: Response;
  /** The next event, comments (pings) skipped. Rejects if none comes in time or the stream ends. */
  next(): Promise<SseEvent>;
  /** Drops the connection. */
  close(): void;
}

/** The fields of one frame; `undefined` for a comment, which has no `event:`. */
function parseFrame(frame: string): SseEvent | undefined {
  const fields = new Map<string, string>();
  for (const line of frame.split('\n')) {
    const [, name, value] = /^([^:]+): ?(.*)$/.exec(line) ?? [];
    if (name !== undefined && value !== undefined) fields.set(name, value);
  }
  const event = fields.get('event');
  if (event === undefined) return undefined;
  return { event, id: fields.get('id'), data: fields.get('data') ?? '' };
}

/** Opens a Server-Sent Events stream, with `Last-Event-ID` for a reconnect. */
export async function openSse(
  url: string,
  { lastEventId }: { lastEventId?: string } = {},
): Promise<SseStream> {
  const controller = new AbortController();
  const response = await fetch(url, {
    headers: lastEventId === undefined ? {} : { 'last-event-id': lastEventId },
    signal: controller.signal,
  });
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = '';

  const read = async (): Promise<SseEvent> => {
    for (;;) {
      const end = buffered.indexOf('\n\n');
      if (end === -1) {
        const { value, done } = await reader.read();
        if (done) throw new Error('The event stream ended');
        buffered += value;
        continue;
      }
      const event = parseFrame(buffered.slice(0, end));
      buffered = buffered.slice(end + 2);
      if (event) return event;
    }
  };

  return {
    response,
    next: async () => {
      // Aborting fails the pending read, so a missing event doesn't hang the test.
      const timeout = setTimeout(
        () => controller.abort(new Error(`No event within ${EVENT_TIMEOUT_MS} ms`)),
        EVENT_TIMEOUT_MS,
      );
      try {
        return await read();
      } finally {
        clearTimeout(timeout);
      }
    },
    close: () => controller.abort(),
  };
}
