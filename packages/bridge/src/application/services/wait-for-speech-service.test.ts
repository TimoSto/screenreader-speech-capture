import { InProcessEventBus } from '../../adapters/out/memory/in-process-event-bus.js';
import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import { getEventListeners } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeClock, speechLog, settle, FakeEventLoop } from '../../../test/fakes.js';
import type { AppError } from '../../domain/errors.js';
import { shuttingDown } from '../support/abort.js';
import { REPLAY_BATCH } from '../support/follow-log.js';
import { SpeechService } from './speech-service.js';
import { WaitForSpeechService } from './wait-for-speech-service.js';

let clock: FakeClock;

function setup(maxEntries = 100, eventLoop = new FakeEventLoop()) {
  const events = new InProcessEventBus();
  const log = speechLog(events, maxEntries);
  const speech = new SpeechService({ log, events, clock, eventLoop: new FakeEventLoop() });
  const shutdown = new AbortController();
  const waits = new WaitForSpeechService({
    log,
    events,
    clock,
    eventLoop,
    shutdown: shutdown.signal,
  });
  const say = (text: string) =>
    speech.record({ text, voice: null, connectionId: 1, source: 'tcp' });
  const startSession = (name: string) => {
    log.startSession({ name, run: null, client: null, startedAt: new Date() });
  };
  return { speech, waits, say, events, startSession, shutdown };
}

beforeEach(() => (clock = new FakeClock()));

describe('WaitForSpeechService', () => {
  it('returns a matching entry that is already in the buffer', async () => {
    const { waits, say } = setup();
    say('Submit, button');
    await expect(
      waits.wait({ contains: 'Submit', since: 0, timeoutMs: 1000 }),
    ).resolves.toMatchObject({ status: 'matched', entry: { seq: 1, text: 'Submit, button' } });
  });

  it('waits for a matching entry that arrives later', async () => {
    const { waits, say } = setup();
    const result = waits.wait({ regex: '^Edit', since: 0, timeoutMs: 1000 });
    say('Submit, button');
    say('Edit, Name');
    await expect(result).resolves.toMatchObject({
      status: 'matched',
      entry: { seq: 2, text: 'Edit, Name' },
    });
  });

  it('only counts entries after since', async () => {
    const { waits, say } = setup();
    say('Submit');
    const result = waits.wait({ contains: 'submit', normalize: true, since: 1, timeoutMs: 1000 });
    say('SUBMIT  again');
    await expect(result).resolves.toMatchObject({ status: 'matched', entry: { seq: 2 } });
  });

  it('never matches markers', async () => {
    const { waits, speech } = setup();
    const result = settle(waits.wait({ contains: 'step', since: 0, timeoutMs: 1000 }));
    speech.addMarker('step 1');
    await clock.advance(1000);
    expect(result.value).toMatchObject({ status: 'timeout' });
  });

  it('times out with every entry seen after since', async () => {
    const { waits, say } = setup();
    say('one');
    const result = settle(waits.wait({ contains: 'three', since: 0, timeoutMs: 500 }));
    say('two');
    await clock.advance(499);
    expect(result.done).toBe(false);
    await clock.advance(1);
    const timeout = result.value;
    if (timeout?.status !== 'timeout') throw new Error('expected a timeout');
    expect(timeout.seen.map((e) => e.text)).toEqual(['one', 'two']);
    expect(timeout.omitted).toBe(0);
  });

  it('answers a timeout with the last entries seen, and how many came before', async () => {
    const { waits, say } = setup(10_000);
    const total = 2 * API_LIMITS.wait.seen + 5;
    for (let i = 0; i < total; i++) say(`t${i}`);
    const result = settle(waits.wait({ contains: 'never', since: 0, timeoutMs: 100 }));
    say('late');
    // The turns of the event loop during the look: the timeout starts after it.
    for (let i = 0; i < total / REPLAY_BATCH; i++) await clock.advance(0);
    await clock.advance(100);
    const timeout = result.value;
    if (timeout?.status !== 'timeout') throw new Error('expected a timeout');
    expect(timeout.seen).toHaveLength(API_LIMITS.wait.seen);
    expect(timeout.seen.at(-1)?.text).toBe('late');
    expect(timeout.seen[0]?.text).toBe(`t${total + 1 - API_LIMITS.wait.seen}`);
    expect(timeout.omitted).toBe(total + 1 - API_LIMITS.wait.seen);
  });

  describe('while its look through the buffer is paused', () => {
    /**
     * The buffer holds just as many entries as a look reads before it pauses, until `resume()`.
     */
    function setupPaused() {
      const eventLoop = new FakeEventLoop();
      eventLoop.hold();
      const all = setup(10_000, eventLoop);
      for (let i = 0; i < REPLAY_BATCH; i++) all.say('earlier');
      const resume = async () => {
        eventLoop.resume();
        await clock.advance(0);
      };
      return { ...all, resume };
    }

    it('finds a match after the pause, also one added meanwhile', async () => {
      const { waits, say, resume } = setupPaused();
      say('two');
      const result = settle(waits.wait({ contains: 'four', since: 0, timeoutMs: 1000 }));
      say('three');
      say('four');
      expect(result.done).toBe(false);
      await resume();
      expect(result.value).toMatchObject({
        status: 'matched',
        entry: { text: 'four', seq: REPLAY_BATCH + 3 },
      });
    });

    it('finds buffered speech even when the timeout is shorter than the look', async () => {
      const { waits, say, resume } = setupPaused();
      say('two');
      const result = settle(waits.wait({ contains: 'two', since: 0, timeoutMs: 0 }));
      await clock.advance(50);
      expect(result.done).toBe(false);
      await resume();
      expect(result.value).toMatchObject({ status: 'matched', entry: { text: 'two' } });
    });

    it('times out only after the whole buffer has been looked through', async () => {
      const { waits, say, resume } = setupPaused();
      say('two');
      const result = settle(waits.wait({ contains: 'three', since: 0, timeoutMs: 50 }));
      await clock.advance(1000);
      await resume();
      await clock.advance(49);
      expect(result.done).toBe(false);
      await clock.advance(1);
      const timeout = result.value;
      if (timeout?.status !== 'timeout') throw new Error('expected a timeout');
      expect(timeout.seen).toHaveLength(REPLAY_BATCH + 1);
      expect(timeout.seen.at(-1)?.text).toBe('two');
    });

    // With nothing buffered after the pause, the look has caught up, so the timeout runs meanwhile.
    it('finds a match from before the timeout that came during the pause', async () => {
      const { waits, say, resume } = setupPaused();
      const result = settle(waits.wait({ contains: 'Submit', since: 0, timeoutMs: 100 }));
      say('Submit');
      await clock.advance(150);
      expect(result.done).toBe(false);
      await resume();
      expect(result.value).toMatchObject({ status: 'matched', entry: { text: 'Submit' } });
    });

    it('times out once the look is over when its time ran out during the pause', async () => {
      const { waits, say, resume } = setupPaused();
      const result = settle(waits.wait({ contains: 'Submit', since: 0, timeoutMs: 100 }));
      say('two');
      await clock.advance(150);
      await resume();
      const timeout = result.value;
      if (timeout?.status !== 'timeout') throw new Error('expected a timeout');
      expect(timeout.seen).toHaveLength(REPLAY_BATCH + 1);
      expect(timeout.seen.at(-1)?.text).toBe('two');
    });

    it('can be ended by a shutdown', async () => {
      const { waits, say, shutdown } = setupPaused();
      say('two');
      const result = settle(waits.wait({ contains: 'two', since: 0, timeoutMs: 50 }));
      shutdown.abort(shuttingDown());
      await clock.advance(0);
      expect((result.error as AppError).kind).toBe('unavailable');
    });
  });

  it('unsubscribes once a buffered entry matched', async () => {
    const { waits, say, events } = setup();
    say('Submit');
    let active = 0;
    const subscribe = events.subscribe.bind(events);
    vi.spyOn(events, 'subscribe').mockImplementation((listener) => {
      active++;
      const unsubscribe = subscribe(listener);
      return () => {
        active--;
        unsubscribe();
      };
    });
    await expect(
      waits.wait({ contains: 'Submit', since: 0, timeoutMs: 1000 }),
    ).resolves.toMatchObject({ status: 'matched' });
    expect(active).toBe(0);
  });

  it('stops listening when aborted', async () => {
    const { waits, events } = setup();
    const subscribe = vi.spyOn(events, 'subscribe');
    const controller = new AbortController();
    const result = settle(
      waits.wait({ contains: 'x', since: 0, timeoutMs: 1000, signal: controller.signal }),
    );
    controller.abort(new Error('client went away'));
    await clock.advance(0);
    expect((result.error as Error).message).toBe('client went away');
    const unsubscribe = subscribe.mock.results[0]!.value as () => boolean;
    expect(unsubscribe()).toBe(false); // already removed
  });

  it('rejects pending and later waits with SERVICE_UNAVAILABLE on shutdown', async () => {
    const { waits, shutdown } = setup();
    const pending = [1, 2].map(() =>
      settle(waits.wait({ contains: 'x', since: 0, timeoutMs: 1000 })),
    );
    shutdown.abort(shuttingDown());
    await clock.advance(0);
    for (const { error } of pending) {
      expect((error as AppError).kind).toBe('unavailable');
    }
    await expect(waits.wait({ contains: 'x', since: 0, timeoutMs: 1000 })).rejects.toMatchObject({
      kind: 'unavailable',
    });
  });

  it('takes its listeners off the shutdown signal once a wait ends', async () => {
    const { waits, say, shutdown } = setup();
    const client = new AbortController();
    say('buffered');
    await waits.wait({ contains: 'buffered' });
    const matched = settle(waits.wait({ contains: 'live', since: 1, timeoutMs: 1000 }));
    const timedOut = settle(waits.wait({ contains: 'never', timeoutMs: 100 }));
    const cancelled = settle(waits.wait({ contains: 'never', signal: client.signal }));
    say('live');
    client.abort(new Error('client went away'));
    await clock.advance(100);
    expect([matched.done, timedOut.done, cancelled.done]).toEqual([true, true, true]);
    expect(getEventListeners(shutdown.signal, 'abort')).toHaveLength(0);
  });

  it('defaults since and timeoutMs, and checks their range', async () => {
    const { waits, say } = setup();
    say('Submit');
    await expect(waits.wait({ contains: 'Submit' })).resolves.toMatchObject({
      entry: { seq: 1 },
    });
    const result = settle(waits.wait({ contains: 'never' }));
    await clock.advance(API_LIMITS.wait.timeoutMs.default);
    expect(result.value).toMatchObject({ status: 'timeout' });
    await expect(
      waits.wait({ contains: 'x', timeoutMs: API_LIMITS.wait.timeoutMs.max + 1 }),
    ).rejects.toMatchObject({ details: { field: 'timeoutMs' } });
  });

  it('rejects invalid match options', async () => {
    const { waits } = setup();
    await expect(waits.wait({ since: 0, timeoutMs: 1000 })).rejects.toMatchObject({
      kind: 'invalid',
    });
    await expect(waits.wait({ regex: '(', since: 0, timeoutMs: 1000 })).rejects.toMatchObject({
      details: { field: 'regex' },
    });
  });

  it('only matches entries of the session, resolving current when the wait starts', async () => {
    const { waits, say, startSession } = setup();
    startSession('a');
    say('Submit in a');
    await expect(
      waits.wait({ contains: 'Submit', session: 'current', timeoutMs: 1000 }),
    ).resolves.toMatchObject({ status: 'matched', entry: { seq: 1, sessionId: 1 } });

    const result = settle(waits.wait({ contains: 'Next', session: 'current', timeoutMs: 1000 }));
    startSession('b');
    say('Next in b');
    await clock.advance(1000);
    // Only session a's entries were seen, not the one of the session started later.
    const timeout = result.value;
    if (timeout?.status !== 'timeout') throw new Error('expected a timeout');
    expect(timeout.seen.map((e) => e.text)).toEqual(['Submit in a']);
  });

  it('rejects an unknown session with NOT_FOUND', async () => {
    const { waits } = setup();
    await expect(waits.wait({ contains: 'x', session: 'current' })).rejects.toMatchObject({
      kind: 'not-found',
    });
  });
});
