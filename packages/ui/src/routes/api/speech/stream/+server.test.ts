import { describe, expect, it } from 'vitest';
import type { SessionScope } from '#lib/core/sessions.js';
import { bridgeWith, callRoute } from '../../../../test/route.js';
import { GET } from './+server.js';

interface Opened {
  scope: SessionScope | null;
  lastEventId: string | null;
  signal: AbortSignal;
}

function streamingBridge(opened: Opened[], body = 'event: entry\ndata: {}\n\n') {
  return bridgeWith({
    openSpeechStream: (scope, lastEventId, signal) => {
      opened.push({ scope, lastEventId, signal });
      return Promise.resolve(new Response(body, { headers: { 'x-upstream': '1' } }));
    },
  });
}

describe('GET /api/speech/stream', () => {
  it("relays the bridge's stream body with its own SSE headers", async () => {
    const opened: Opened[] = [];
    const response = await callRoute(GET, {
      bridge: streamingBridge(opened, 'id: 7\nevent: clear\n\n'),
      url: '/ui/api/speech/stream?session=none',
    });
    expect(await response.text()).toBe(': open\n\nid: 7\nevent: clear\n\n');
    expect(Object.fromEntries(response.headers)).toEqual({
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    });
    expect(opened).toMatchObject([{ scope: 'none', lastEventId: null }]);
  });

  it('sends something before the bridge does, so that the browser sees the stream open', async () => {
    let cancelled = false;
    const silent = new ReadableStream({
      cancel: () => {
        cancelled = true;
      },
    });
    const response = await callRoute(GET, {
      bridge: bridgeWith({ openSpeechStream: () => Promise.resolve(new Response(silent)) }),
      url: '/ui/api/speech/stream',
    });
    const reader = response.body!.getReader();
    const { value } = await reader.read();
    expect(new TextDecoder().decode(value)).toBe(': open\n\n');
    await reader.cancel();
    expect(cancelled).toBe(true);
  });

  it('resumes from ?since= on the first request, and from Last-Event-ID when the browser sends it', async () => {
    const opened: Opened[] = [];
    const bridge = streamingBridge(opened);
    await callRoute(GET, { bridge, url: '/ui/api/speech/stream?since=0' });
    await callRoute(GET, {
      bridge,
      url: '/ui/api/speech/stream?session=2&since=0',
      init: { headers: { 'last-event-id': '41' } },
    });
    expect(opened).toMatchObject([
      { scope: null, lastEventId: '0' },
      { scope: 2, lastEventId: '41' },
    ]);
  });

  it('ends the upstream request when the browser goes away', async () => {
    const opened: Opened[] = [];
    const controller = new AbortController();
    await callRoute(GET, {
      bridge: streamingBridge(opened),
      url: '/ui/api/speech/stream',
      init: { signal: controller.signal },
    });
    controller.abort();
    expect(opened[0]?.signal.aborted).toBe(true);
  });

  it('answers 400 for a session that is neither an id nor none', async () => {
    const call = callRoute(GET, {
      bridge: bridgeWith({}),
      url: '/ui/api/speech/stream?session=-1',
    });
    await expect(call).rejects.toMatchObject({ status: 400 });
  });
});
