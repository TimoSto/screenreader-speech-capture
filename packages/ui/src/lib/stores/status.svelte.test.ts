import { describe, expect, it, vi } from 'vitest';
import { statusWith } from '../../test/status.js';
import { createStatusStore } from './status.svelte.js';

describe('createStatusStore', () => {
  it('shows the seeded status only while none is shown, and ignores null', () => {
    const store = createStatusStore({ fetch: vi.fn() });
    store.seed(null);
    expect(store.status).toBeNull();
    const first = statusWith();
    store.seed(first);
    store.seed(statusWith({ buffer: { size: 5, maxEntries: 10, firstSeq: 1, lastSeq: 5 } }));
    expect(store.status).toEqual(first);
  });

  it('reads once on init', async () => {
    const status = statusWith();
    const api = { fetch: vi.fn(() => Promise.resolve(status)) };
    const store = createStatusStore(api);
    store.init();
    await store.refresh();
    expect(api.fetch).toHaveBeenCalledTimes(1);
    expect(store.status).toEqual(status);
    expect(store.reachable).toBe(true);
    expect(store.reading).toBe(false);
  });

  it('shares one read between overlapping refreshes', async () => {
    let resolve: (value: ReturnType<typeof statusWith>) => void = () => {};
    const api = {
      fetch: vi.fn(() => new Promise<ReturnType<typeof statusWith>>((r) => (resolve = r))),
    };
    const store = createStatusStore(api);
    const a = store.refresh();
    const b = store.refresh();
    expect(store.reading).toBe(true);
    resolve(statusWith());
    await Promise.all([a, b]);
    expect(api.fetch).toHaveBeenCalledTimes(1);
    expect(store.reading).toBe(false);
  });

  it('keeps the last status when a read fails, and recovers on the next one', async () => {
    const first = statusWith();
    const second = statusWith({ buffer: { size: 2, maxEntries: 10, firstSeq: 1, lastSeq: 2 } });
    const api = { fetch: vi.fn() };
    api.fetch.mockResolvedValueOnce(first);
    const store = createStatusStore(api);
    await store.refresh();
    api.fetch.mockRejectedValueOnce(new Error('down'));
    await store.refresh();
    expect(store.reachable).toBe(false);
    expect(store.status).toEqual(first);
    api.fetch.mockResolvedValueOnce(second);
    await store.refresh();
    expect(store.reachable).toBe(true);
    expect(store.status).toEqual(second);
  });
});
