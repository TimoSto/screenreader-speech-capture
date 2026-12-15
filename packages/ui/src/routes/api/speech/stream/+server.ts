import { scopeParam } from '#lib/server/scope.js';
import type { RequestHandler } from './$types';

/**
 * An SSE comment the browser ignores. SvelteKit sends the headers only with the first piece of the
 * body, so without it `EventSource` would not open until the bridge has something to say: an empty
 * log would keep loading, and a stream that is back would still look lost.
 */
const OPENED = new TextEncoder().encode(': open\n\n');

/** `body` with {@link OPENED} before it. */
const openedAtOnce = (body: ReadableStream<Uint8Array<ArrayBuffer>>) =>
  body.pipeThrough(
    new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      start: (controller) => controller.enqueue(OPENED),
    }),
  );

/**
 * Relays the bridge's SSE stream to the browser. `?session=<id|none>` and `Last-Event-ID` go
 * through (`?since=0` replays the whole buffer), so the browser's own reconnects replay what it
 * missed. The upstream request ends when
 * the browser goes away.
 */
export const GET: RequestHandler = async ({ url, request, locals }) => {
  const upstream = await locals.bridge.openSpeechStream(
    scopeParam(url),
    // `EventSource` cannot set the header on its first request, so `?since=` stands in for it; the
    // header it sends itself when it reconnects wins.
    request.headers.get('last-event-id') ?? url.searchParams.get('since'),
    request.signal,
  );
  return new Response(upstream.body && openedAtOnce(upstream.body), {
    headers: {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    },
  });
};
