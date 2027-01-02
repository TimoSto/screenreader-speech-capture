import { describe, expect, it, vi } from 'vitest';
import type { SpeechEntryDto } from '@screenreader-speech-capture/shared';
import {
  MAX_ROWS,
  type SpeechApi,
  type SpeechFeed,
  type SpeechFeedHandlers,
} from '#lib/core/speech.js';
import type { SessionScope } from '#lib/core/sessions.js';
import { createSpeechStore } from './speech.svelte.js';

const entry = (seq: number, kind: 'speech' | 'marker' = 'speech'): SpeechEntryDto => ({
  seq,
  kind,
  text: `text ${seq}`,
  receivedAt: '2026-11-12T09:00:00.000Z',
  source: 'tcp',
  voice: null,
  connectionId: null,
  sessionId: null,
});

function fakes() {
  const opened: {
    scope: SessionScope;
    live: boolean;
    handlers: SpeechFeedHandlers;
    since: number | undefined;
    close: () => void;
  }[] = [];
  const feed: SpeechFeed = {
    open(scope, live, handlers, since) {
      const close = vi.fn();
      opened.push({ scope, live, handlers, since, close });
      return close;
    },
  };
  const labels: string[] = [];
  const cleared: SessionScope[] = [];
  const wiped: number[] = [];
  const api: SpeechApi = {
    addMarker(label) {
      labels.push(label);
      return label === 'bad' ? Promise.reject(new Error('refused')) : Promise.resolve();
    },
    clear(scope) {
      cleared.push(scope);
      return scope === 4 ? Promise.reject(new Error('refused')) : Promise.resolve();
    },
    clearAll() {
      wiped.push(1);
      return wiped.length > 1 ? Promise.reject(new Error('refused')) : Promise.resolve();
    },
  };
  return { feed, api, opened, labels, cleared, wiped };
}

describe('createSpeechStore', () => {
  it('collects the entries of the feed', () => {
    const { feed, api, opened } = fakes();
    const store = createSpeechStore(feed, api);
    store.open(2, true);
    opened[0].handlers.onEntries([entry(1)]);
    opened[0].handlers.onEntries([entry(2)]);
    expect(opened[0].scope).toBe(2);
    expect(store.entries.map((e) => e.seq)).toEqual([1, 2]);
  });

  it('drops an entry it has already seen (a replay after a reconnect)', () => {
    const { feed, api, opened } = fakes();
    const store = createSpeechStore(feed, api);
    store.open('none', true);
    opened[0].handlers.onEntries([entry(1)]);
    opened[0].handlers.onEntries([entry(2)]);
    opened[0].handlers.onEntries([entry(2)]);
    opened[0].handlers.onEntries([entry(1)]);
    expect(store.entries.map((e) => e.seq)).toEqual([1, 2]);
  });

  it('empties the table when the bridge wipes its buffer', () => {
    const { feed, api, opened } = fakes();
    const store = createSpeechStore(feed, api);
    store.open('none', true);
    opened[0].handlers.onEntries([entry(1)]);
    opened[0].handlers.onClear();
    expect(store.entries).toEqual([]);
    opened[0].handlers.onEntries([entry(2)]);
    expect(store.entries.map((e) => e.seq)).toEqual([2]);
  });

  it('stops the old feed and starts empty when the scope changes', () => {
    const { feed, api, opened } = fakes();
    const store = createSpeechStore(feed, api);
    store.open(1, true);
    opened[0].handlers.onEntries([entry(1)]);
    store.open(2, true);
    expect(opened[0].close).toHaveBeenCalledOnce();
    expect(store.entries).toEqual([]);
    expect(opened[1].scope).toBe(2);
  });

  it('stops the feed with the function open returns', () => {
    const { feed, api, opened } = fakes();
    const store = createSpeechStore(feed, api);
    const stop = store.open(1, true);
    stop();
    stop();
    expect(opened[0].close).toHaveBeenCalledOnce();
  });

  it('keeps the newest rows when the cap is reached', () => {
    const { feed, api, opened } = fakes();
    const store = createSpeechStore(feed, api);
    store.open(1, true);
    for (let seq = 1; seq <= MAX_ROWS + 2; seq++) opened[0].handlers.onEntries([entry(seq)]);
    expect(store.entries).toHaveLength(MAX_ROWS);
    expect(store.entries[0].seq).toBe(3);
    expect(store.olderHidden).toBe(true);
    opened[0].handlers.onClear();
    expect(store.olderHidden).toBe(false);
  });

  it('opens the shown scope again on a retry', () => {
    const { feed, api, opened } = fakes();
    const store = createSpeechStore(feed, api);
    const stop = store.open(1, true);
    opened[0].handlers.onState('failed');
    store.retry(false);
    expect(opened[0].close).toHaveBeenCalled();
    expect(opened[1]).toMatchObject({ scope: 1, live: false });
    expect(store.connection).toBe('connecting');
    stop();
    expect(opened[1].close).toHaveBeenCalled();
  });

  it('tells the feed whether the scope is live', () => {
    const { feed, api, opened } = fakes();
    const store = createSpeechStore(feed, api);
    store.open(1, false);
    expect(opened[0].live).toBe(false);
  });

  it('adds a batch in order and skips what it already shows', () => {
    const { feed, api, opened } = fakes();
    const store = createSpeechStore(feed, api);
    store.open(1, false);
    opened[0].handlers.onEntries([entry(1), entry(2), entry(3)]);
    opened[0].handlers.onEntries([entry(2), entry(3), entry(4)]);
    expect(store.entries.map((e) => e.seq)).toEqual([1, 2, 3, 4]);
  });

  it('follows the connection state', () => {
    const { feed, api, opened } = fakes();
    const store = createSpeechStore(feed, api);
    store.open(1, true);
    expect(store.connection).toBe('connecting');
    opened[0].handlers.onState('live');
    expect(store.connection).toBe('live');
  });

  it('adds a marker through the api and leaves the table to the feed', async () => {
    const { feed, api, labels } = fakes();
    const store = createSpeechStore(feed, api);
    await store.addMarker('step 3');
    expect(labels).toEqual(['step 3']);
    expect(store.entries).toEqual([]);
  });

  it('clears a scope through the api and leaves the table to the feed', async () => {
    const { feed, api, cleared, opened } = fakes();
    const store = createSpeechStore(feed, api);
    store.open(3, true);
    opened[0].handlers.onEntries([entry(1)]);
    await store.clear(3);
    expect(cleared).toEqual([3]);
    expect(store.entries).toHaveLength(1);
    opened[0].handlers.onClear();
    expect(store.entries).toEqual([]);
    await expect(store.clear(4)).rejects.toThrow('refused');
  });

  it('wipes everything through the api and leaves the table to the feed', async () => {
    const { feed, api, wiped, opened } = fakes();
    const store = createSpeechStore(feed, api);
    store.open(3, true);
    opened[0].handlers.onEntries([entry(1)]);
    await store.clearAll();
    expect(wiped).toHaveLength(1);
    expect(store.entries).toHaveLength(1);
    opened[0].handlers.onClear();
    expect(store.entries).toEqual([]);
    await expect(store.clearAll()).rejects.toThrow('refused');
  });

  it('marks a gap before the next entry after truncated', () => {
    const { feed, api, opened } = fakes();
    const store = createSpeechStore(feed, api);
    store.open(3, true);
    opened[0].handlers.onTruncated();
    opened[0].handlers.onEntries([entry(1)]);
    expect(store.gaps).toEqual([1]);
    opened[0].handlers.onTruncated();
    expect(store.gapPending).toBe(true);
    opened[0].handlers.onEntries([entry(9)]);
    expect(store.gaps).toEqual([1, 9]);
    expect(store.gapPending).toBe(false);
    opened[0].handlers.onClear();
    expect(store.gaps).toEqual([]);
  });

  it('passes on the reason a marker was refused', async () => {
    const { feed, api } = fakes();
    const store = createSpeechStore(feed, api);
    await expect(store.addMarker('bad')).rejects.toThrow('refused');
  });
});

describe('a speech store whose session ends while it is shown', () => {
  function ended() {
    const { feed, api, opened } = fakes();
    const store = createSpeechStore(feed, api);
    store.open(3, true);
    opened[0].handlers.onState('live');
    opened[0].handlers.onEntries([entry(1), entry(2)]);
    return { store, opened };
  }
  const seqs = (store: ReturnType<typeof createSpeechStore>) => store.entries.map((e) => e.seq);

  it('reads what came after the last row, and is ended once that has arrived', () => {
    const { store, opened } = ended();
    store.finish();
    expect(opened[0].close).toHaveBeenCalledOnce();
    expect(opened[1]).toMatchObject({ scope: 3, live: false, since: 2 });
    opened[1].handlers.onState('connecting');
    expect(store.connection).toBe('live');
    expect(seqs(store)).toEqual([1, 2]);
    opened[1].handlers.onEntries([entry(3)]);
    expect(store.connection).toBe('live');
    opened[1].handlers.onState('ended');
    expect(store.connection).toBe('ended');
    expect(seqs(store)).toEqual([1, 2, 3]);
  });

  it('stays paused, and shows the last entries when it resumes', () => {
    const { store, opened } = ended();
    store.pause();
    store.finish();
    opened[1].handlers.onEntries([entry(3)]);
    opened[1].handlers.onState('ended');
    expect(store.paused).toBe(true);
    expect(seqs(store)).toEqual([1, 2]);
    expect(store.newer).toBe(1);
    store.resume();
    expect(seqs(store)).toEqual([1, 2, 3]);
  });

  it('reports a failed read, and stops it with the function open returned', () => {
    const { feed, api, opened } = fakes();
    const store = createSpeechStore(feed, api);
    const stop = store.open(3, true);
    store.finish();
    expect(opened[1].since).toBe(0);
    opened[1].handlers.onState('failed');
    expect(store.connection).toBe('failed');
    stop();
    expect(opened[1].close).toHaveBeenCalledOnce();
  });

  it('finishes once, and not a scope that was opened as an ended one', () => {
    const { store, opened } = ended();
    store.finish();
    store.finish();
    expect(opened).toHaveLength(2);
    store.open(2, false);
    store.finish();
    expect(opened).toHaveLength(3);
  });
});

describe('a paused speech store', () => {
  function paused() {
    const { feed, api, opened } = fakes();
    const store = createSpeechStore(feed, api);
    store.open(3, true);
    opened[0].handlers.onEntries([entry(1), entry(2)]);
    store.pause();
    return { store, opened, handlers: opened[0].handlers };
  }
  const seqs = (store: ReturnType<typeof createSpeechStore>) => store.entries.map((e) => e.seq);

  it('keeps its rows and counts the new entries, and shows them when it resumes', () => {
    const { store, handlers } = paused();
    handlers.onTruncated();
    handlers.onEntries([entry(2), entry(5), entry(6)]);
    expect(store.paused).toBe(true);
    expect(seqs(store)).toEqual([1, 2]);
    expect(store.gaps).toEqual([]);
    expect(store.gapPending).toBe(false);
    expect(store.newer).toBe(2);
    store.resume();
    expect(store.paused).toBe(false);
    expect(seqs(store)).toEqual([1, 2, 5, 6]);
    expect(store.gaps).toEqual([5]);
    expect(store.newer).toBe(0);
  });

  it('keeps its rows when the cap drops them behind the pause', () => {
    const { store, handlers } = paused();
    handlers.onEntries(Array.from({ length: MAX_ROWS }, (_, index) => entry(index + 3)));
    expect(seqs(store)).toEqual([1, 2]);
    expect(store.olderHidden).toBe(false);
    store.resume();
    expect(store.entries).toHaveLength(MAX_ROWS);
    expect(store.olderHidden).toBe(true);
  });

  it('keeps its first rows when paused again', () => {
    const { store, handlers } = paused();
    handlers.onEntries([entry(3)]);
    store.pause();
    expect(seqs(store)).toEqual([1, 2]);
  });

  it('ends the pause with a clear or another scope', () => {
    const cleared = paused();
    cleared.handlers.onClear();
    expect(cleared.store.paused).toBe(false);
    expect(cleared.store.entries).toEqual([]);
    const switched = paused();
    switched.store.open(4, true);
    expect(switched.store.paused).toBe(false);
    expect(switched.store.entries).toEqual([]);
  });
});
