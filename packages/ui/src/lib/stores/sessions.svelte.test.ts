/* eslint-disable @typescript-eslint/unbound-method -- `vi.fn` spies on the fake API are asserted on directly */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SessionsApi, SessionsState } from '#lib/core/sessions.js';
import { createSessionsStore } from './sessions.svelte.js';
import { sessionWith } from '../../test/session.js';

const session = (id: number, endedAt: string | null = null) =>
  sessionWith({ id, name: `session ${id}`, endedAt });

function fakeApi(initial: Pick<SessionsState, 'sessions' | 'currentId'> & Partial<SessionsState>) {
  let state: SessionsState = { outsideEntries: 0, now: Date.now(), ...initial };
  const api: SessionsApi = {
    list: vi.fn(() => Promise.resolve(state)),
    start: vi.fn((name: string) => {
      const started = session(state.sessions.length + 1);
      state = { ...state, sessions: [started, ...state.sessions], currentId: started.id };
      return Promise.resolve({ ...started, name, replaced: null });
    }),
    end: vi.fn(() => {
      state = { ...state, currentId: null };
      return Promise.resolve();
    }),
    delete: vi.fn((id: number) => {
      state = { ...state, sessions: state.sessions.filter((s) => s.id !== id) };
      return Promise.resolve();
    }),
  };
  return api;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('createSessionsStore', () => {
  it('keeps the number of entries outside any session', async () => {
    const api = fakeApi({ sessions: [], currentId: null, outsideEntries: 5 });
    const store = createSessionsStore(api);
    const stop = store.init();
    await vi.waitFor(() => expect(store.outsideEntries).toBe(5));
    stop();
  });

  it('shows the seed at once and then reads the list', async () => {
    const api = fakeApi({ sessions: [session(2), session(1)], currentId: 2 });
    const store = createSessionsStore(api);
    store.seed({ sessions: [session(1)], currentId: 1, outsideEntries: 0, now: Date.now() });
    const stop = store.init();
    expect(store.currentId).toBe(1);
    await vi.waitFor(() => expect(store.currentId).toBe(2));
    expect(store.sessions.map((s) => s.id)).toEqual([2, 1]);
    stop();
  });

  it('shows the list of a later visit, and keeps the last one when its load failed', () => {
    const store = createSessionsStore(fakeApi({ sessions: [], currentId: null }));
    store.seed({ sessions: [session(1)], currentId: 1, outsideEntries: 0, now: 1 });
    store.seed({ sessions: [session(2)], currentId: 2, outsideEntries: 0, now: 2 });
    expect(store.currentId).toBe(2);
    store.seed(null);
    expect(store.currentId).toBe(2);
  });

  it("keeps the bridge's time, however far the browser's clock is off", async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const behind = 1_000_000 - 60_000;
    const api = fakeApi({ sessions: [session(1)], currentId: 1, now: behind + 500 });
    const store = createSessionsStore(api);
    store.seed({ sessions: [session(1)], currentId: 1, outsideEntries: 0, now: behind });
    expect(store.now).toBe(behind);
    const stop = store.init();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.now).toBe(behind + 500);
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.now).toBe(behind + 1500);
    expect(store.bridgeNow()).toBe(behind + 1500);
    stop();
  });

  it('is loaded once a list is applied, and not after a failed first read', async () => {
    const api = fakeApi({ sessions: [session(1)], currentId: 1 });
    const store = createSessionsStore(api);
    expect(store.loaded).toBe(false);
    const stop = store.init();
    await vi.waitFor(() => expect(store.loaded).toBe(true));
    stop();

    const down = fakeApi({ sessions: [], currentId: null });
    vi.mocked(down.list).mockRejectedValue(new Error('down'));
    const failed = createSessionsStore(down);
    const stopFailed = failed.init();
    await vi.waitFor(() => expect(failed.reachable).toBe(false));
    expect(failed.loaded).toBe(false);
    stopFailed();
  });

  it('keeps the last list when the bridge cannot be reached', async () => {
    const api = fakeApi({ sessions: [session(1)], currentId: 1 });
    vi.mocked(api.list).mockRejectedValue(new Error('down'));
    const store = createSessionsStore(api);
    store.seed({ sessions: [session(1)], currentId: 1, outsideEntries: 0, now: Date.now() });
    const stop = store.init();
    await vi.waitFor(() => expect(store.reachable).toBe(false));
    expect(store.sessions).toHaveLength(1);
    stop();
  });

  it('reads again after a start and after an end', async () => {
    const api = fakeApi({ sessions: [], currentId: null });
    const store = createSessionsStore(api);
    const stop = store.init();
    await store.start('checkout test', null);
    expect(api.start).toHaveBeenCalledWith('checkout test', null);
    expect(store.currentId).toBe(1);
    await store.end(1);
    expect(api.end).toHaveBeenCalledWith(1);
    expect(store.currentId).toBeNull();
    stop();
  });

  it('reads again after a delete', async () => {
    const api = fakeApi({ sessions: [session(1, '2026-11-12T09:00:00.000Z')], currentId: null });
    const store = createSessionsStore(api);
    const stop = store.init();
    await vi.waitFor(() => expect(store.sessions).toHaveLength(1));
    await store.delete(1);
    expect(api.delete).toHaveBeenCalledWith(1);
    expect(store.sessions).toEqual([]);
    stop();
  });

  it('reads the list again on refresh', async () => {
    const api = fakeApi({ sessions: [], currentId: null });
    const store = createSessionsStore(api);
    const stop = store.init();
    await vi.waitFor(() => expect(api.list).toHaveBeenCalledTimes(1));
    await store.refresh();
    expect(api.list).toHaveBeenCalledTimes(2);
    stop();
  });

  it('lets a failed start reject with the bridge message and changes nothing', async () => {
    const api = fakeApi({ sessions: [], currentId: null });
    vi.mocked(api.start).mockRejectedValue(new Error('name too long'));
    const store = createSessionsStore(api);
    await expect(store.start('x', null)).rejects.toThrow('name too long');
    expect(store.sessions).toEqual([]);
  });

  it('reads the list again after a refused start, so the running session shows', async () => {
    const api = fakeApi({ sessions: [session(1)], currentId: 1 });
    vi.mocked(api.start).mockRejectedValue(new Error('already running'));
    const store = createSessionsStore(api);
    await expect(store.start('x', null)).rejects.toThrow('already running');
    await vi.waitFor(() => expect(store.currentId).toBe(1));
  });

  it('ticks now only while a session is live and stops on dispose', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const api = fakeApi({ sessions: [session(1)], currentId: 1 });
    const store = createSessionsStore(api);
    store.seed({ sessions: [session(1)], currentId: 1, outsideEntries: 0, now: Date.now() });
    const stop = store.init();
    const before = store.now;
    vi.advanceTimersByTime(1000);
    expect(store.now).toBeGreaterThan(before);
    stop();
    const stopped = store.now;
    vi.advanceTimersByTime(5000);
    expect(store.now).toBe(stopped);
  });
});
