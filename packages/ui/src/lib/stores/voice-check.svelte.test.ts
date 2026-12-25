import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  InputCaptureDto,
  SpeechEntryDto,
  StatusDto,
} from '@screenreader-speech-capture/shared';
import {
  CHECK_CAPTURE,
  LISTEN_TIMEOUT_MS,
  MAX_HEARD,
  QUIET_MS,
  type SpeechProbeHandlers,
} from '#lib/core/setup.js';
import { sessionWith } from '../../test/session.js';
import { statusWith } from '../../test/status.js';
import { createVoiceCheckStore } from './voice-check.svelte.js';

const entry = (seq: number, patch: Partial<SpeechEntryDto> = {}): SpeechEntryDto => ({
  seq,
  kind: 'speech',
  text: `text ${seq}`,
  receivedAt: '2026-11-12T09:00:00.000Z',
  source: 'tcp',
  voice: null,
  connectionId: null,
  sessionId: null,
  ...patch,
});
const marker = (seq: number) => entry(seq, { kind: 'marker', text: 'step 1' });

const captured = (...entries: SpeechEntryDto[]): InputCaptureDto => ({
  status: entries.length > 0 ? 'silent' : 'no-speech',
  startSeq: 41,
  entries,
  omitted: 0,
  truncated: false,
});

function setup(lastSeq: number | null = 41) {
  const status: StatusDto = statusWith({
    buffer: { size: 1, maxEntries: 10, firstSeq: lastSeq, lastSeq },
  });
  const opened: { since: number; handlers: SpeechProbeHandlers; close: () => void }[] = [];
  const calls: string[] = [];
  const statusApi = { fetch: vi.fn(() => Promise.resolve(status)) };
  const keys = {
    pressAndCapture: vi.fn((chord: string, _capture: unknown, _signal: AbortSignal) => {
      calls.push(`press ${chord}`);
      return Promise.resolve(captured(entry(42)));
    }),
  };
  const store = createVoiceCheckStore(
    statusApi,
    {
      listen(since, handlers) {
        const close = vi.fn();
        calls.push('listen');
        opened.push({ since, handlers, close });
        return close;
      },
    },
    keys,
  );
  return { store, statusApi, keys, opened, calls };
}

describe('voice check store', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('says whether a session is running, and when the bridge does not tell', async () => {
    const { store, statusApi } = setup();
    expect(await store.checkSession()).toBe('none');
    const current = sessionWith();
    statusApi.fetch.mockResolvedValueOnce(statusWith({ session: { current, count: 1 } }));
    expect(await store.checkSession()).toBe('running');
    statusApi.fetch.mockRejectedValueOnce(new Error('down'));
    expect(await store.checkSession()).toBe('unknown');
  });

  it('listens from the newest entry on, without a marker or keys', async () => {
    const { store, opened, calls } = setup();
    await store.start('manual');
    expect(opened[0].since).toBe(41);
    expect(store.phase).toBe('listening');
    expect(calls).toEqual(['listen']);
  });

  it('listens from the start with an empty buffer', async () => {
    const { store, opened } = setup(null);
    await store.start('manual');
    expect(opened[0].since).toBe(0);
  });

  it('collects the speech until it pauses, then closes the stream', async () => {
    const { store, opened } = setup();
    await store.start('manual');
    opened[0].handlers.onEntry(entry(42));
    await vi.advanceTimersByTimeAsync(QUIET_MS - 1);
    opened[0].handlers.onEntry(entry(43));
    await vi.advanceTimersByTimeAsync(QUIET_MS - 1);
    expect(store.phase).toBe('listening');
    expect(store.entries).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(store.phase).toBe('heard');
    expect(opened[0].close).toHaveBeenCalledOnce();
    // What the screen reader says about the result comes too late to join it.
    opened[0].handlers.onEntry(entry(44));
    expect(store.entries.map(({ seq }) => seq)).toEqual([42, 43]);
    await vi.advanceTimersByTimeAsync(LISTEN_TIMEOUT_MS);
    expect(store.phase).toBe('heard');
  });

  it('stops at the most it shows', async () => {
    const { store, opened } = setup();
    await store.start('manual');
    for (let seq = 42; seq < 42 + MAX_HEARD + 2; seq++) opened[0].handlers.onEntry(entry(seq));
    expect(store.phase).toBe('heard');
    expect(store.entries).toHaveLength(MAX_HEARD);
    expect(opened[0].close).toHaveBeenCalledOnce();
  });

  it('still collects what starts just before the time is up', async () => {
    const { store, opened } = setup();
    await store.start('manual');
    await vi.advanceTimersByTimeAsync(LISTEN_TIMEOUT_MS - 1);
    opened[0].handlers.onEntry(entry(42));
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(store.phase).toBe('heard');
  });

  it('shows what arrived before the connection was lost', async () => {
    const { store, opened } = setup();
    await store.start('manual');
    opened[0].handlers.onEntry(entry(42));
    opened[0].handlers.onState('reconnecting');
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(store.phase).toBe('heard');
    expect(store.reconnecting).toBe(false);
  });

  it('shows what arrived before the stream was gone', async () => {
    const { store, opened } = setup();
    await store.start('manual');
    opened[0].handlers.onEntry(entry(42));
    opened[0].handlers.onState('failed');
    expect(store.phase).toBe('heard');
    expect(store.entries.map(({ seq }) => seq)).toEqual([42]);
  });

  it('is silent when nothing arrives in time', async () => {
    const { store, opened } = setup();
    await store.start('manual');
    opened[0].handlers.onEntry(marker(42));
    await vi.advanceTimersByTimeAsync(LISTEN_TIMEOUT_MS);
    expect(store.phase).toBe('silent');
    expect(opened[0].close).toHaveBeenCalledOnce();
  });

  it('sends the keys and shows the speech the bridge captured', async () => {
    const { store, keys, calls } = setup();
    await store.start('keys');
    expect(calls).toEqual(['press Insert+T']);
    expect(keys.pressAndCapture.mock.calls[0]?.[1]).toEqual(CHECK_CAPTURE);
    expect(store.via).toBe('keys');
    expect(store.phase).toBe('heard');
    expect(store.entries.map(({ seq }) => seq)).toEqual([42]);
  });

  it('shows at most the first entries of a capture', async () => {
    const { store, keys } = setup();
    const many = Array.from({ length: MAX_HEARD + 2 }, (_, i) => entry(42 + i));
    keys.pressAndCapture.mockResolvedValue(captured(...many));
    await store.start('keys');
    expect(store.entries).toEqual(many.slice(0, MAX_HEARD));
  });

  it('is silent when the keys bring no speech', async () => {
    const { store, keys } = setup();
    keys.pressAndCapture.mockResolvedValue(captured());
    await store.start('keys');
    expect(store.phase).toBe('silent');
  });

  it('fails with the reason when the keys are refused', async () => {
    const { store, keys } = setup();
    keys.pressAndCapture.mockRejectedValue(new Error('only on Windows'));
    await store.start('keys');
    expect(store.phase).toBe('failed');
    expect(store.failure).toBe('only on Windows');
  });

  it('ends the capture when stopped, and ignores its answer', async () => {
    const { store, keys } = setup();
    let answer!: (capture: InputCaptureDto) => void;
    keys.pressAndCapture.mockImplementation(
      () => new Promise<InputCaptureDto>((resolve) => (answer = resolve)),
    );
    const started = store.start('keys');
    expect(store.phase).toBe('listening');
    store.stop();
    expect(keys.pressAndCapture.mock.calls[0]?.[2].aborted).toBe(true);
    answer(captured(entry(42)));
    await started;
    expect(store.phase).toBe('idle');
    expect(store.entries).toEqual([]);
  });

  it('fails when the status cannot be read', async () => {
    const { store, statusApi, opened } = setup();
    statusApi.fetch.mockRejectedValue(new Error('502'));
    await store.start('manual');
    expect(store.phase).toBe('failed');
    expect(store.failure).toBe('The bridge is not reachable.');
    expect(opened).toHaveLength(0);
  });

  it('fails when the stream is gone', async () => {
    const { store, opened } = setup();
    await store.start('manual');
    opened[0].handlers.onState('failed');
    expect(store.phase).toBe('failed');
    expect(opened[0].close).toHaveBeenCalledOnce();
  });

  it('fails instead of staying silent while the connection is lost', async () => {
    const { store, opened } = setup();
    await store.start('manual');
    opened[0].handlers.onState('reconnecting');
    expect(store.reconnecting).toBe(true);
    await vi.advanceTimersByTimeAsync(LISTEN_TIMEOUT_MS);
    expect(store.phase).toBe('failed');
    expect(store.reconnecting).toBe(false);
  });

  it('ignores an earlier run after a new start', async () => {
    const { store, opened } = setup();
    await store.start('manual');
    await store.start('manual');
    expect(opened[0].close).toHaveBeenCalledOnce();
    opened[0].handlers.onEntry(entry(42));
    expect(store.phase).toBe('listening');
  });

  it('opens nothing when stopped while the status is read', async () => {
    const { store, opened } = setup();
    const started = store.start('manual');
    store.stop();
    await started;
    expect(opened).toHaveLength(0);
    expect(store.phase).toBe('idle');
  });

  it('drops what an earlier run collected after a new start', async () => {
    const { store, opened } = setup();
    await store.start('manual');
    opened[0].handlers.onEntry(entry(42));
    await store.start('manual');
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(store.phase).toBe('listening');
    opened[1].handlers.onEntry(entry(43));
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(store.entries.map(({ seq }) => seq)).toEqual([43]);
  });

  it('drops what it collected when stopped', async () => {
    const { store, opened } = setup();
    await store.start('manual');
    opened[0].handlers.onEntry(entry(42));
    store.stop();
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(store.phase).toBe('idle');
    expect(store.entries).toEqual([]);
  });

  it('forgets the result when stopped', async () => {
    const { store, opened } = setup();
    await store.start('manual');
    opened[0].handlers.onEntry(entry(42));
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(store.phase).toBe('heard');
    store.stop();
    expect(store.phase).toBe('idle');
    expect(store.entries).toEqual([]);
  });
});
