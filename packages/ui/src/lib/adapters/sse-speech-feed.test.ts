import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpeechEntryDto } from '@screenreader-speech-capture/shared';
import type { SpeechFeedHandlers } from '#lib/core/speech.js';
import { SseSpeechFeed } from './sse-speech-feed.js';

class FakeEventSource {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 2;
  static instances: FakeEventSource[] = [];

  readyState = FakeEventSource.CONNECTING;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  readonly listeners = new Map<string, (event: unknown) => void>();

  constructor(readonly url: string) {
    FakeEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.set(type, listener);
  }

  close(): void {
    this.closed = true;
    this.readyState = FakeEventSource.CLOSED;
  }

  emit(type: string, data?: string): void {
    this.listeners.get(type)?.({ data });
  }
}

const entry = (seq: number): SpeechEntryDto => ({
  seq,
  kind: 'speech',
  text: `text ${seq}`,
  receivedAt: '2026-11-12T09:00:00.000Z',
  source: 'tcp',
  voice: null,
  connectionId: null,
  sessionId: null,
});

function handlers() {
  const calls: string[] = [];
  const h: SpeechFeedHandlers = {
    onEntries: (es) => calls.push(`entries ${es.map((e) => e.seq).join(',')}`),
    onClear: () => calls.push('clear'),
    onTruncated: () => calls.push('truncated'),
    onState: (s) => calls.push(`state ${s}`),
  };
  return { h, calls };
}

const feed = new SseSpeechFeed('/ui/api/speech/stream', '/ui/api/speech');
const source = () => FakeEventSource.instances[0];
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Lets the batch of a stream's entries run out. */
const runBatch = () => vi.advanceTimersByTime(50);

beforeEach(() => {
  FakeEventSource.instances = [];
  vi.stubGlobal('EventSource', FakeEventSource);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SseSpeechFeed, live scope', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('follows the scope from the start of the buffer and reports connecting, then live', () => {
    const { h, calls } = handlers();
    feed.open('a b' as never, true, h);
    expect(source().url).toBe('/ui/api/speech/stream?session=a%20b&since=0');
    source().onopen?.();
    expect(calls).toEqual(['state connecting', 'state live']);
  });

  it('passes valid entries and drops malformed or invalid ones', () => {
    const { h, calls } = handlers();
    feed.open(3, true, h);
    source().emit('entry', JSON.stringify(entry(1)));
    source().emit('entry', '{not json');
    source().emit('entry', JSON.stringify({ seq: 'x' }));
    source().emit('entry', JSON.stringify(entry(2)));
    runBatch();
    expect(calls).toEqual(['state connecting', 'entries 1,2']);
  });

  it('passes a long replay on in one batch, not entry by entry', () => {
    const { h } = handlers();
    const onEntries = vi.fn();
    feed.open(3, true, { ...h, onEntries });
    for (let seq = 1; seq <= 3000; seq++) source().emit('entry', JSON.stringify(entry(seq)));
    runBatch();
    expect(onEntries).toHaveBeenCalledOnce();
    expect(onEntries.mock.calls[0][0]).toHaveLength(3000);
  });

  it('does not wait for a pause: entries that keep coming are passed on', () => {
    const { h, calls } = handlers();
    feed.open(3, true, h);
    for (let seq = 1; seq <= 4; seq++) {
      source().emit('entry', JSON.stringify(entry(seq)));
      vi.advanceTimersByTime(30);
    }
    expect(calls).toEqual(['state connecting', 'entries 1,2', 'entries 3,4']);
  });

  it('passes on what came before a gap first, and drops what a clear wiped', () => {
    const { h, calls } = handlers();
    feed.open(3, true, h);
    source().emit('entry', JSON.stringify(entry(1)));
    source().emit('truncated');
    source().emit('entry', JSON.stringify(entry(5)));
    source().emit('clear');
    source().emit('entry', JSON.stringify(entry(6)));
    runBatch();
    expect(calls).toEqual(['state connecting', 'entries 1', 'truncated', 'clear', 'entries 6']);
  });

  it('relays clear and truncated', () => {
    const { h, calls } = handlers();
    feed.open(3, true, h);
    source().emit('clear');
    source().emit('truncated');
    expect(calls).toEqual(['state connecting', 'clear', 'truncated']);
  });

  it('shows a drop as reconnecting and a refused stream as failed', () => {
    const { h, calls } = handlers();
    feed.open(3, true, h);
    source().onerror?.();
    source().readyState = FakeEventSource.CLOSED;
    source().onerror?.();
    expect(calls).toEqual(['state connecting', 'state reconnecting', 'state failed']);
  });

  it('closes the stream when the returned function is called', () => {
    const { h, calls } = handlers();
    const close = feed.open(3, true, h);
    source().emit('entry', JSON.stringify(entry(1)));
    close();
    expect(source().closed).toBe(true);
    runBatch();
    expect(calls).toEqual(['state connecting']);
  });
});

describe('SseSpeechFeed.listen', () => {
  it('reads every scope from `since` and forwards entries and states', () => {
    const onEntry = vi.fn();
    const onState = vi.fn();
    const close = feed.listen(41, { onEntry, onState });
    expect(source().url).toBe('/ui/api/speech/stream?since=41');
    source().onopen?.();
    source().emit('entry', JSON.stringify(entry(42)));
    source().onerror?.();
    expect(onState.mock.calls).toEqual([['live'], ['reconnecting']]);
    expect(onEntry).toHaveBeenCalledWith(entry(42));
    close();
    expect(source().closed).toBe(true);
  });
});

describe('SseSpeechFeed, ended session', () => {
  const page = (entries: SpeechEntryDto[], hasMore: boolean, truncated = false) =>
    new Response(JSON.stringify({ entries, hasMore, truncated }), {
      headers: { 'content-type': 'application/json' },
    });

  it('reads page by page from the last seq, then reports ended', async () => {
    const urls: string[] = [];
    const pages = [page([entry(1), entry(2)], true), page([entry(3)], false)];
    vi.stubGlobal('fetch', (url: string) => {
      urls.push(url);
      return Promise.resolve(pages.shift());
    });
    const { h, calls } = handlers();
    feed.open(7, false, h);
    await settle();
    expect(FakeEventSource.instances).toHaveLength(0);
    expect(urls).toEqual([
      '/ui/api/speech?session=7&since=0&limit=1000',
      '/ui/api/speech?session=7&since=2&limit=1000',
    ]);
    expect(calls).toEqual(['state connecting', 'entries 1,2', 'entries 3', 'state ended']);
  });

  it('reads only what came after `since`', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      urls.push(url);
      return Promise.resolve(page([entry(6)], false));
    });
    const { h, calls } = handlers();
    feed.open(7, false, h, 5);
    await settle();
    expect(urls).toEqual(['/ui/api/speech?session=7&since=5&limit=1000']);
    expect(calls).toEqual(['state connecting', 'entries 6', 'state ended']);
  });

  it('reports entries the session lost before the page that follows them', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(page([entry(4)], false, true)));
    const { h, calls } = handlers();
    feed.open(7, false, h);
    await settle();
    expect(calls).toEqual(['state connecting', 'truncated', 'entries 4', 'state ended']);
  });

  it('stops on an empty page that claims more', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(page([], true)));
    const { h, calls } = handlers();
    feed.open(7, false, h);
    await settle();
    expect(calls).toEqual(['state connecting', 'entries ', 'state ended']);
  });

  it('reports failed when a read fails', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(null, { status: 500 })));
    const { h, calls } = handlers();
    feed.open(7, false, h);
    await settle();
    expect(calls).toEqual(['state connecting', 'state failed']);
  });

  it('reports nothing more after it is closed', async () => {
    vi.stubGlobal(
      'fetch',
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const { h, calls } = handlers();
    const close = feed.open(7, false, h);
    close();
    await settle();
    expect(calls).toEqual(['state connecting']);
  });
});
