import { beforeEach, describe, expect, it } from 'vitest';
import { FakeClock, FakeEventLoop, speechLog } from '../../../test/fakes.js';
import type { WatchEvent } from '../ports/in/manage-speech.js';
import { SpeechService } from '../services/speech-service.js';
import { followLog, followUntil, REPLAY_BATCH } from './follow-log.js';
import { SpeechEvents } from './speech-events.js';

let clock: FakeClock;
beforeEach(() => (clock = new FakeClock()));

const show = (event: WatchEvent) =>
  event.type === 'entry'
    ? event.entry.text
    : event.type === 'position'
      ? `position ${event.seq}`
      : event.type;

describe('followLog', () => {
  function setup(maxEntries = 100, runStartedAt = 1) {
    const events = new SpeechEvents();
    const log = speechLog(events, maxEntries, runStartedAt);
    const eventLoop = new FakeEventLoop();
    const speech = new SpeechService({ log, events, clock, eventLoop });
    const say = (...texts: string[]) => {
      for (const text of texts)
        speech.record({ text, voice: null, connectionId: 1, source: 'tcp' });
    };
    const seen: string[] = [];
    const follow = (
      since: number | null,
      options: Parameters<typeof followLog>[3] = {},
      sessionId?: number | null,
      staleSince?: 'wait' | 'replay',
    ) =>
      followLog(
        { log, events, eventLoop },
        { since, sessionId, ...(staleSince ? { staleSince } : {}) },
        (e) => seen.push(show(e)),
        options,
      );
    return { log, events, eventLoop, speech, say, seen, follow };
  }

  it.each([
    ['nothing to replay', []],
    ['entries to replay', ['a', 'b']],
  ])('says once that a since from an earlier run is a gap, with %s', (_name, spoken) => {
    const { say, seen, follow } = setup(100, 1_000);
    say(...spoken);
    follow(5);
    expect(seen).toEqual(['truncated', ...spoken]);
  });

  /** A `pace` that pauses after the first replayed entry, until `resume()`. */
  function pauser() {
    let calls = 0;
    let release: (() => void) | undefined;
    return {
      pace: () => (++calls === 1 ? new Promise<void>((resolve) => (release = resolve)) : undefined),
      resume: async () => {
        release?.();
        await clock.advance(0);
      },
    };
  }

  describe('onCaughtUp', () => {
    /** `onCaughtUp` noted among the events, so its place between them shows. */
    const noting = (seen: string[]) => () => seen.push('caught up');

    it('comes once, after the buffered entries and before newer ones', () => {
      const { say, seen, follow } = setup();
      say('one', 'two');
      follow(0, { onCaughtUp: noting(seen) });
      say('three');
      expect(seen).toEqual(['one', 'two', 'caught up', 'three']);
    });

    it('is not put off by entries added while the replay is paused', async () => {
      const { say, seen, follow } = setup();
      say('one', 'two');
      const { pace, resume } = pauser();
      follow(0, { pace, onCaughtUp: noting(seen) });
      say('three');
      expect(seen).toEqual(['one']);
      await resume();
      expect(seen).toEqual(['one', 'two', 'caught up', 'three']);
    });

    it.each([
      ['nothing is buffered', [], 0],
      ['nothing is after since', ['a'], 1],
      ['since is ahead of the log', ['a'], 9],
      ['without since', ['a'], null],
    ])('comes at once when %s', (_name, spoken, since) => {
      const { say, seen, follow } = setup();
      say(...spoken);
      follow(since, { onCaughtUp: noting(seen) });
      expect(seen.at(-1)).toBe('caught up');
      expect(seen.filter((e) => e === 'caught up')).toHaveLength(1);
    });

    it('comes when the newest buffered entry is not of the session', () => {
      const { say, speech, log, seen, follow } = setup();
      log.startSession({ name: 'a', run: null, client: null, startedAt: new Date() });
      say('in a');
      log.endSession(new Date());
      speech.addMarker('outside');
      follow(0, { onCaughtUp: noting(seen) }, 1);
      expect(seen).toEqual(['in a', 'caught up']);
    });

    it('comes when the rest was cleared while the replay was paused', async () => {
      const { say, speech, seen, follow } = setup();
      say('one', 'two');
      const { pace, resume } = pauser();
      follow(0, { pace, onCaughtUp: noting(seen) });
      speech.clear();
      await resume();
      expect(seen.filter((e) => e === 'caught up')).toHaveLength(1);
    });
  });

  describe('onLive', () => {
    it('comes once, after everything that arrived during a pause', async () => {
      const { say, seen, follow } = setup();
      say('one', 'two');
      const { pace, resume } = pauser();
      follow(0, { pace, onLive: () => seen.push('live') });
      say('three');
      expect(seen).toEqual(['one']);
      await resume();
      say('four');
      expect(seen).toEqual(['one', 'two', 'three', 'live', 'four']);
    });

    it.each([
      ['without since', null],
      ['when nothing is after since', 1],
    ])('comes at once %s', (_name, since) => {
      const { say, seen, follow } = setup();
      say('one');
      follow(since, { onLive: () => seen.push('live') });
      expect(seen.filter((e) => e === 'live')).toHaveLength(1);
    });
  });

  describe('the turns it gives other work', () => {
    const lines = (count: number) => Array.from({ length: count }, (_line, i) => `t${i}`);

    it(`come every ${REPLAY_BATCH} entries, and not before`, async () => {
      const { say, seen, follow, eventLoop } = setup(1000);
      const texts = lines(2 * REPLAY_BATCH + 1);
      say(...texts);
      eventLoop.hold();
      follow(0);
      expect(seen).toEqual(texts.slice(0, REPLAY_BATCH));
      expect(eventLoop.turns).toBe(1);
      eventLoop.resume();
      await clock.advance(0);
      await clock.advance(0);
      expect(seen).toEqual(texts);
      expect(eventLoop.turns).toBe(2);
    });

    it('are counted for each follow on its own', () => {
      const { say, seen, follow, eventLoop } = setup(1000);
      say(...lines(REPLAY_BATCH + 1));
      eventLoop.hold();
      follow(REPLAY_BATCH + 1 - 100);
      seen.length = 0;
      follow(0);
      expect(seen).toHaveLength(REPLAY_BATCH);
    });

    it("count an entry after which the reader's pace paused", async () => {
      const { say, seen, follow, eventLoop } = setup(1000);
      say(...lines(REPLAY_BATCH + 1));
      eventLoop.hold();
      const { pace, resume } = pauser();
      follow(0, { pace });
      expect(seen).toHaveLength(1);
      await resume();
      expect(seen).toHaveLength(REPLAY_BATCH);
    });

    it.each(['reader', 'turn'] as const)(
      'are waited for together with a pause of the reader (%s over first)',
      async (first) => {
        const { say, seen, follow, eventLoop } = setup(1000);
        say(...lines(REPLAY_BATCH + 1));
        eventLoop.hold();
        let calls = 0;
        let drain: (() => void) | undefined;
        follow(0, {
          pace: () =>
            ++calls === REPLAY_BATCH
              ? new Promise<void>((resolve) => (drain = resolve))
              : undefined,
        });
        const ends = [() => drain?.(), () => eventLoop.resume()];
        if (first === 'turn') ends.reverse();
        ends[0]?.();
        await clock.advance(0);
        expect(seen).toHaveLength(REPLAY_BATCH);
        ends[1]?.();
        await clock.advance(0);
        expect(seen).toHaveLength(REPLAY_BATCH + 1);
      },
    );
  });

  it('replays, then follows live, without gap or duplicate', () => {
    const { say, seen, follow } = setup();
    say('one', 'two');
    follow(1);
    say('three');
    expect(seen).toEqual(['two', 'three']);
  });

  it('sees entries added during a paused replay once, in order', async () => {
    const { say, seen, follow } = setup();
    say('one', 'two');
    const { pace, resume } = pauser();
    follow(0, { pace });
    say('three');
    await resume();
    say('four');
    expect(seen).toEqual(['one', 'two', 'three', 'four']);
  });

  it('starts with the position, then only follows new entries, without since', () => {
    const { say, seen, follow } = setup();
    say('old');
    follow(null);
    say('new');
    expect(seen).toEqual(['position 1', 'new']);
  });

  it('gives the position of a log without entries, and after a clear', () => {
    const { log, say, seen, follow, speech } = setup();
    follow(null);
    say('a', 'b');
    speech.clear();
    follow(null);
    expect(log.headSeq).toBe(2);
    expect(seen).toEqual(['position 0', 'a', 'b', 'clear', 'position 2']);
  });

  it('replays the whole buffer after a truncated for a since above every seq, if asked to', () => {
    const { say, seen, follow } = setup();
    say('one', 'two');
    follow(500, {}, undefined, 'replay');
    say('three');
    expect(seen).toEqual(['truncated', 'one', 'two', 'three']);
  });

  it('says truncated once for a stale since when the replay was truncated too', () => {
    const { say, seen, follow } = setup(2);
    say('one', 'two', 'three');
    follow(500, {}, undefined, 'replay');
    expect(seen).toEqual(['truncated', 'two', 'three']);
  });

  it('keeps waiting for entries above a since above every seq, unless asked to replay', () => {
    const { say, seen, follow } = setup();
    say('one', 'two');
    follow(500);
    say('three');
    expect(seen).toEqual(['truncated']);
  });

  it('treats a since equal to the newest seq as caught up, not stale', () => {
    const { say, seen, follow } = setup();
    say('one', 'two');
    follow(2, {}, undefined, 'replay');
    say('three');
    expect(seen).toEqual(['three']);
  });

  it("follows one session's entries live, and passes clear and session events", () => {
    const { log, say, seen, follow, speech } = setup();
    log.startSession({ name: 'a', run: null, client: null, startedAt: new Date() });
    say('a1');
    follow(0, {}, 1);
    log.startSession({ name: 'b', run: null, client: null, startedAt: new Date() });
    say('b1');
    speech.clear();
    expect(seen).toEqual(['a1', 'session', 'session', 'clear']);
  });

  it('passes a scoped clear only to feeds of that scope, and to unfiltered ones', () => {
    const { log, say, seen, follow, events, eventLoop, speech } = setup();
    log.startSession({ name: 'a', run: null, client: null, startedAt: new Date() });
    say('a1');
    log.startSession({ name: 'b', run: null, client: null, startedAt: new Date() });
    const ofA: string[] = [];
    const ofB: string[] = [];
    const outside: string[] = [];
    const all = seen;
    follow(0, {}, 1);
    const watch = (into: string[], sessionId: number | null) =>
      followLog(
        { log, events, eventLoop },
        { since: null, sessionId },
        (event) => event.type === 'clear' && into.push(`clear ${String(event.sessionId)}`),
      );
    watch(ofA, 1);
    watch(ofB, 2);
    watch(outside, null);
    followLog({ log, events, eventLoop }, { since: null, sessionId: undefined }, (event) => {
      if (event.type === 'clear') all.push(`all ${String(event.sessionId)}`);
    });
    speech.clear(2);
    speech.clear('none');
    expect(ofB).toEqual(['clear 2']);
    expect(ofA).toEqual([]);
    expect(outside).toEqual(['clear null']);
    expect(all).toContain('all 2');
    expect(all).toContain('all null');
  });

  it('delivers nothing after stop', () => {
    const { say, seen, follow } = setup();
    const stop = follow(null);
    say('before');
    stop();
    say('after');
    expect(seen).toEqual(['position 0', 'before']);
  });
});

describe('followUntil', () => {
  it('rejects with the error onEvent throws on a live event, not with a timeout', async () => {
    const events = new SpeechEvents();
    const log = speechLog(events);
    const result = followUntil(
      { log, events, eventLoop: new FakeEventLoop(), clock },
      {
        since: 0,
        sessionId: undefined,
        signal: new AbortController().signal,
        timeLeft: () => 100,
        startTimer: 'at once',
      },
      () => {
        throw new Error('boom');
      },
    );
    const rejected = expect(result).rejects.toThrow('boom');
    log.addMarker('live', new Date());
    await clock.advance(100);
    await rejected;
  });
});
