import { InProcessEventBus } from '../../adapters/out/memory/in-process-event-bus.js';
import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeClock, speechLog, FakeEventLoop } from '../../../test/fakes.js';
import type { SpeechEvent } from '../../domain/speech-event.js';
import type { WatchEvent } from '../ports/in/manage-speech.js';
import { REPLAY_PAGE } from '../support/follow-log.js';
import { SpeechService } from './speech-service.js';

let clock: FakeClock;

function setup(maxEntries = 100) {
  const events = new InProcessEventBus();
  const published: SpeechEvent[] = [];
  events.subscribe((event) => published.push(event));
  const speech = new SpeechService({
    log: speechLog(events, maxEntries),
    events,
    clock,
    eventLoop: new FakeEventLoop(),
  });
  return { speech, published };
}

beforeEach(() => (clock = new FakeClock(new Date('2026-11-07T14:00:00.000Z'))));

describe('SpeechService', () => {
  it('records captured lines with voice, connection and timestamp, and publishes them', async () => {
    const { speech, published } = setup();
    await clock.advance(250);
    speech.record({ text: 'Submit, button', voice: 'dev', connectionId: 3, source: 'tcp' });

    const [entry] = speech.list({ since: 0, limit: 10 }).entries;
    expect(entry).toEqual({
      seq: 1,
      kind: 'speech',
      text: 'Submit, button',
      receivedAt: new Date('2026-11-07T14:00:00.250Z'),
      source: 'tcp',
      voice: 'dev',
      connectionId: 3,
      sessionId: null,
      level: 'info',
    });
    expect(published).toEqual([{ type: 'entry', entry }]);
  });

  it('adds markers into the same timeline', () => {
    const { speech, published } = setup();
    speech.record({ text: 'one', voice: null, connectionId: 1, source: 'tcp' });
    const marker = speech.addMarker('  step 3 ');
    expect(marker).toMatchObject({ seq: 2, kind: 'marker', text: 'step 3', source: 'api' });
    expect(published.at(-1)).toEqual({ type: 'entry', entry: marker });
  });

  it('rejects empty markers', () => {
    expect(() => setup().speech.addMarker('  ')).toThrow(/label/);
  });

  it('finds the newest marker with a trimmed label, in a scope', () => {
    const { speech } = setup();
    speech.addMarker('step 1');
    const newest = speech.addMarker('step 1');
    expect(speech.latestMarker('  step 1 ')).toEqual(newest);
    expect(speech.latestMarker('step 1', 'none')).toEqual(newest);
    expect(speech.latestMarker('step 2')).toBeNull();
    expect(() => speech.latestMarker(' ')).toThrow(/label/);
    expect(() => speech.latestMarker('x'.repeat(1001))).toThrow(/label/);
    expect(() => speech.latestMarker('step 1', 'current')).toThrow(/session/i);
  });

  it('lists with default since and limit, and checks their range', () => {
    const { speech } = setup();
    for (let i = 0; i < 3; i++)
      speech.record({ text: `l${i}`, voice: null, connectionId: 1, source: 'tcp' });
    expect(speech.list().entries.map((e) => e.seq)).toEqual([1, 2, 3]);
    for (const options of [{ limit: 0 }, { limit: API_LIMITS.list.max + 1 }, { since: -1 }]) {
      expect(() => speech.list(options)).toThrow(
        expect.objectContaining({ kind: 'invalid' }) as Error,
      );
    }
  });

  it('clears one scope, keeps the session and publishes a scoped clear event', () => {
    const events = new InProcessEventBus();
    const log = speechLog(events);
    const published: SpeechEvent[] = [];
    events.subscribe((event) => published.push(event));
    const speech = new SpeechService({ log, events, clock, eventLoop: new FakeEventLoop() });
    speech.record({ text: 'outside', voice: null, connectionId: 1, source: 'tcp' });
    log.startSession({ name: 'a', run: null, client: null, startedAt: new Date() });
    speech.record({ text: 'a1', voice: null, connectionId: 1, source: 'tcp' });
    speech.addMarker('mark');
    speech.clear('current');
    expect(published.at(-1)).toEqual({ type: 'clear', sessionId: 1 });
    expect(speech.list({ since: 0 }).entries.map((e) => e.text)).toEqual(['outside']);
    expect(log.currentSession()).toMatchObject({ id: 1 });
    speech.clear('none');
    expect(published.at(-1)).toEqual({ type: 'clear', sessionId: null });
    expect(speech.list({ since: 0 }).entries).toEqual([]);
    expect(log.currentSession()).toMatchObject({ id: 1 });
  });

  it('clears and publishes a clear event', () => {
    const { speech, published } = setup();
    speech.record({ text: 'one', voice: null, connectionId: 1, source: 'tcp' });
    speech.clear();
    expect(speech.list({ since: 0, limit: 10 }).entries).toEqual([]);
    expect(published.at(-1)).toEqual({ type: 'clear' });
  });
});

describe('SpeechService.watch', () => {
  it('replays entries after since, then follows new events until stopped', () => {
    const { speech } = setup();
    speech.record({ text: 'one', voice: null, connectionId: 1, source: 'tcp' });
    speech.record({ text: 'two', voice: null, connectionId: 1, source: 'tcp' });
    const seen: string[] = [];
    const stop = speech.watch(1, (event) =>
      seen.push(event.type === 'entry' ? event.entry.text : 'clear'),
    );
    speech.record({ text: 'three', voice: null, connectionId: 1, source: 'tcp' });
    speech.clear();
    stop();
    speech.record({ text: 'four', voice: null, connectionId: 1, source: 'tcp' });
    expect(seen).toEqual(['two', 'three', 'clear']);
  });

  it('reports truncated before the replay when entries after since were dropped', () => {
    const { speech } = setup(2);
    for (const text of ['one', 'two', 'three'])
      speech.record({ text, voice: null, connectionId: 1, source: 'tcp' });
    const seen: string[] = [];
    speech.watch(0, (event) => seen.push(event.type === 'entry' ? event.entry.text : event.type));
    expect(seen).toEqual(['truncated', 'two', 'three']);
  });

  it('only follows new events without since', () => {
    const { speech } = setup();
    speech.record({ text: 'one', voice: null, connectionId: 1, source: 'tcp' });
    const seen: number[] = [];
    speech.watch(null, (event) => event.type === 'entry' && seen.push(event.entry.seq));
    speech.record({ text: 'two', voice: null, connectionId: 1, source: 'tcp' });
    expect(seen).toEqual([2]);
  });
});

describe('SpeechService.watch with pace', () => {
  const say = (speech: SpeechService, ...texts: string[]) => {
    for (const text of texts) speech.record({ text, voice: null, connectionId: 1, source: 'tcp' });
  };
  const show = (event: WatchEvent) => (event.type === 'entry' ? event.entry.text : event.type);

  /** A `pace` that pauses after the given replayed entries (1-based), until `resume()`. */
  function pauser(...at: number[]) {
    let calls = 0;
    let release: (() => void) | undefined;
    return {
      pace: () => {
        calls++;
        if (!at.includes(calls)) return undefined;
        return new Promise<void>((resolve) => (release = resolve));
      },
      resume: async () => {
        release?.();
        release = undefined;
        await clock.advance(0);
      },
    };
  }

  it('replays page by page, pausing where pace says, without gap or repeat', async () => {
    const { speech } = setup(10_000);
    const texts = Array.from({ length: REPLAY_PAGE * 2 + 10 }, (_, i) => `t${i}`);
    say(speech, ...texts);
    const seen: string[] = [];
    const { pace, resume } = pauser(3, REPLAY_PAGE + 1);
    speech.watch(0, (event) => seen.push(show(event)), { pace });
    expect(seen).toEqual(texts.slice(0, 3));
    await resume();
    // Its own turns of the event loop come in between.
    await vi.waitFor(() => expect(seen).toEqual(texts.slice(0, REPLAY_PAGE + 1)));
    await resume();
    await vi.waitFor(() => expect(seen).toEqual(texts));
  });

  it('delivers entries added while paused once, in order, then follows live', async () => {
    const { speech } = setup();
    say(speech, 'one', 'two', 'three');
    const seen: string[] = [];
    const { pace, resume } = pauser(1);
    speech.watch(0, (event) => seen.push(show(event)), { pace });
    say(speech, 'four');
    expect(seen).toEqual(['one']);
    await resume();
    say(speech, 'five');
    expect(seen).toEqual(['one', 'two', 'three', 'four', 'five']);
  });

  it('reports truncated again when entries were dropped while paused', async () => {
    const { speech } = setup(3);
    say(speech, 'one', 'two', 'three');
    const seen: string[] = [];
    const { pace, resume } = pauser(1);
    speech.watch(0, (event) => seen.push(show(event)), { pace });
    say(speech, 'four', 'five', 'six');
    await resume();
    expect(seen).toEqual(['one', 'truncated', 'four', 'five', 'six']);
  });

  it('passes a clear while paused, then replays what came after it', async () => {
    const { speech } = setup();
    say(speech, 'one', 'two');
    const seen: string[] = [];
    const { pace, resume } = pauser(1);
    speech.watch(0, (event) => seen.push(show(event)), { pace });
    speech.clear();
    say(speech, 'three');
    await resume();
    expect(seen).toEqual(['one', 'clear', 'three']);
  });

  it('stops while paused', async () => {
    const { speech } = setup();
    say(speech, 'one', 'two');
    const seen: string[] = [];
    const { pace, resume } = pauser(1);
    const stop = speech.watch(0, (event) => seen.push(show(event)), { pace });
    stop();
    say(speech, 'three');
    await resume();
    expect(seen).toEqual(['one']);
  });

  it('throws from watch for a listener error before the first pause', () => {
    const { speech, published } = setup();
    say(speech, 'one');
    const boom = new Error('boom');
    expect(() =>
      speech.watch(
        0,
        () => {
          throw boom;
        },
        { pace: () => undefined },
      ),
    ).toThrow(boom);
    say(speech, 'two');
    expect(published).toHaveLength(2);
  });

  it.each([
    ['without since', null],
    ['after a replay', 0],
  ])('hands a listener error from a live event to onError and stops, %s', (_name, since) => {
    const { speech } = setup();
    const onError = vi.fn();
    const seen: string[] = [];
    speech.watch(
      since,
      (event) => {
        if (show(event) === 'two') throw new Error('boom');
        if (event.type === 'entry') seen.push(show(event));
      },
      { onError },
    );
    say(speech, 'one', 'two', 'three');
    expect(onError).toHaveBeenCalledExactlyOnceWith(new Error('boom'));
    expect(seen).toEqual(['one']);
  });

  it('hands a listener error from a live event during a pause to onError, once, and stops', async () => {
    const { speech } = setup();
    say(speech, 'one', 'two');
    const onError = vi.fn();
    const seen: string[] = [];
    let fail: ((error: Error) => void) | undefined;
    speech.watch(
      0,
      (event) => {
        if (event.type === 'clear') throw new Error('boom');
        seen.push(show(event));
      },
      { pace: () => new Promise<void>((_resolve, reject) => (fail = reject)), onError },
    );
    speech.clear();
    say(speech, 'three');
    fail?.(new Error('pace'));
    await clock.advance(0);
    expect(onError).toHaveBeenCalledExactlyOnceWith(new Error('boom'));
    expect(seen).toEqual(['one']);
  });

  it('leaves a listener error from a live event to the bus without onError', () => {
    const onListenerError = vi.fn();
    const events = new InProcessEventBus(onListenerError);
    const log = speechLog(events);
    const speech = new SpeechService({ log, events, clock, eventLoop: new FakeEventLoop() });
    speech.watch(null, (event) => {
      if (event.type === 'entry') throw new Error('boom');
    });
    say(speech, 'one', 'two');
    expect(onListenerError).toHaveBeenCalledExactlyOnceWith(new Error('boom'));
  });

  it('throws from watch for a listener error at the position, and stops', () => {
    const { speech } = setup();
    const listener = vi.fn(() => {
      throw new Error('boom');
    });
    expect(() => speech.watch(null, listener)).toThrow('boom');
    say(speech, 'one');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('hands a listener error after a pause to onError and stops', async () => {
    const { speech } = setup();
    say(speech, 'one', 'two');
    const onError = vi.fn();
    const seen: string[] = [];
    const { pace, resume } = pauser(1);
    speech.watch(
      0,
      (event) => {
        if (show(event) === 'two') throw new Error('boom');
        seen.push(show(event));
      },
      { pace, onError },
    );
    await resume();
    say(speech, 'three');
    expect(onError).toHaveBeenCalledWith(new Error('boom'));
    expect(seen).toEqual(['one']);
  });
});
