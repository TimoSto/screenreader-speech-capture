import { httpError } from '../../adapters/out/http/http-error.js';
import { API_LIMITS } from '@screenreader-speech-capture/shared';
import { describe, expect, it, vi } from 'vitest';
import { FakeBridgeApi, FakeClock, CancellableClock } from '../../../test/fakes.js';
import {
  BridgeHttpError,
  BridgeNotReadyError,
  BridgeUnreachableError,
  IncompatibleBridgeError,
  SpeechTimeoutError,
  SpeechTruncatedError,
  TRUNCATED_HINT,
} from '../../domain/errors.js';
import { SystemClock } from '../../adapters/out/clock/system-clock.js';
import type { CallOptions } from '../../domain/call-options.js';
import { SpeechCursor } from '../../domain/speech-cursor.js';
import { SpeechCaptureService } from './speech-capture-service.js';

function setup(clock: FakeClock = new FakeClock()) {
  const api = new FakeBridgeApi();
  api.clock = clock;
  const sr = new SpeechCaptureService({
    api,
    clock,
    cursor: new SpeechCursor(),
    warn: () => undefined,
  });
  return { api, clock, sr };
}

function setupWithLargeBuffer() {
  const { api, sr } = setup();
  api.pageSize = API_LIMITS.list.max;
  // This batch must exceed the argument limit of `push(...entries)` to catch a regression.
  const total = 150_000;
  api.speak('Start');
  for (let i = 1; i < total; i++) api.speak('More');
  return { sr, total };
}

// Before API 1.43 the client could only start from the newest entry still in the buffer.
function omitHeadSeq(api: FakeBridgeApi) {
  const status = api.status.bind(api);
  api.status = async (call) => {
    const snapshot = await status(call);
    delete snapshot.buffer.headSeq;
    return snapshot;
  };
}

const texts = (entries: { text: string }[]) => entries.map((e) => e.text);

describe('cursor', () => {
  it('starts at 0, moves past a match, and only later speech is searched next', async () => {
    const { api, sr } = setup();
    api.speak('Submit, button', 'Name, edit', 'Submit, button');
    expect(sr.cursor()).toBe(0);
    expect((await sr.waitForOutput('Submit')).seq).toBe(1);
    expect(sr.cursor()).toBe(1);
    expect((await sr.waitForOutput('Submit')).seq).toBe(3);
    expect(sr.cursor()).toBe(3);
  });

  it('clear() empties the buffer and resets the cursor; seq goes on', async () => {
    const { api, sr } = setup();
    api.speak('old');
    await sr.waitForOutput('old');
    await sr.clear();
    expect(sr.cursor()).toBe(0);
    api.speak('new');
    expect(await sr.waitForOutput('new')).toMatchObject({ seq: 2 });
  });

  it('clear({ session }) clears one scope, keeps the session and the cursor', async () => {
    const { api, sr } = setup();
    api.speak('outside');
    await sr.startSession('one');
    api.speak('in one');
    await sr.waitForOutput('in one');
    const cursor = sr.cursor();
    await sr.clear({ session: 'current' });
    expect(api.calls).toContain('clear current');
    expect(sr.cursor()).toBe(cursor);
    expect(await sr.getText({ since: 0 })).toBe('outside');
    expect((await sr.sessions()).currentId).toBe(1);
    await sr.clear({ session: 'none' });
    expect(await sr.getText({ since: 0 })).toBe('');
    await sr.startSession('two');
    await expect(sr.clear({ session: 1 })).rejects.toMatchObject({ status: 400 });
  });

  it('setCursor checks the value; getSpeech and getText default to the cursor', async () => {
    const { api, sr } = setup();
    api.speak('a', 'b', 'c');
    sr.setCursor(1);
    expect(texts(await sr.getSpeech())).toEqual(['b', 'c']);
    expect(await sr.getText({ since: 0, separator: ' | ' })).toBe('a | b | c');
    expect(() => sr.setCursor(-1)).toThrow(RangeError);
    expect(() => sr.setCursor(1.5)).toThrow(RangeError);
  });

  it('mark() leaves the cursor alone and its seq works as since', async () => {
    const { api, sr } = setup();
    api.speak('before');
    const marker = await sr.mark('step 1');
    api.speak('after');
    expect(sr.cursor()).toBe(0);
    expect(texts(await sr.getSpeech({ since: marker.seq }))).toEqual(['after']);
  });
});

describe('cursor with concurrent calls', () => {
  it('only moves forward: concurrent waits leave it at the furthest match', async () => {
    const { api, sr } = setup();
    api.speak('a', 'b');
    // The wait for `b` (seq 2) finishes first, the one for `a` (seq 1) last.
    await Promise.all([sr.waitForOutput('b'), sr.waitForOutput('a')]);
    expect(sr.cursor()).toBe(2);
  });

  it('keeps an explicit setCursor over a wait that was already running', async () => {
    const { api, clock, sr } = setup();
    api.speak('a');
    await sr.waitForOutput('a');
    clock.at(300, () => api.speak('x'));
    const pending = sr.waitForOutput('x', { timeout: 1000 });
    sr.setCursor(0);
    await pending;
    expect(sr.cursor()).toBe(0);
  });

  it('keeps the session start over a wait that was already running', async () => {
    const { api, clock, sr } = setup();
    clock.at(300, () => api.speak('x'));
    const pending = sr.waitForOutput('x', { timeout: 1000 });
    const session = await sr.startSession('next');
    await pending;
    expect(sr.cursor()).toBe(session.startSeq);
  });

  it('keeps a clear over a recording that was already running', async () => {
    const { api, sr } = setup();
    await sr.record(async () => {
      await sr.clear();
      api.speak('after the clear');
    });
    expect(sr.cursor()).toBe(0);
  });

  it('reads from where the cursor was when the call started', async () => {
    const { api, sr } = setup();
    api.speak('a', 'b');
    await sr.waitForOutput('a');
    const read = sr.getSpeech();
    sr.setCursor(0);
    expect(texts(await read)).toEqual(['b']);
  });

  it('moves again with a call started after the explicit move', async () => {
    const { api, sr } = setup();
    api.speak('a', 'b');
    await sr.waitForOutput('b');
    sr.setCursor(0);
    await sr.waitForOutput('a');
    expect(sr.cursor()).toBe(1);
  });
});

describe('getSpeech', () => {
  it('pages through hasMore, hides markers unless asked, and applies limit', async () => {
    const { api, sr } = setup();
    api.pageSize = 2;
    api.speak('1', '2');
    await sr.mark('m');
    api.speak('3', '4');
    expect(texts(await sr.getSpeech())).toEqual(['1', '2', '3', '4']);
    expect(texts(await sr.getSpeech({ includeMarkers: true }))).toEqual(['1', '2', 'm', '3', '4']);
    expect(texts(await sr.getSpeech({ limit: 3 }))).toEqual(['1', '2', '3']);
  });
});

describe('getSpeech with a limit', () => {
  const reads = (calls: string[]) => calls.filter((call) => call.startsWith('list'));

  it('reads no further page once it has enough', async () => {
    const { api, sr } = setup();
    api.speak('a', 'b', 'c', 'd', 'e');
    api.pageSize = 2;
    expect(texts(await sr.getSpeech({ limit: 3 }))).toEqual(['a', 'b', 'c']);
    expect(reads(api.calls)).toEqual(['list 0', 'list 2']);
  });

  it('asks for small pages when every entry counts', async () => {
    const { api, sr } = setup();
    api.speak('a', 'b', 'c');
    const list = vi.spyOn(api, 'listPage');
    await sr.getSpeech({ limit: 2, includeMarkers: true });
    expect(list.mock.calls.map(([query]) => query.limit)).toEqual([2]);
  });

  it('reads on past markers it leaves out', async () => {
    const { api, sr } = setup();
    await api.mark('one');
    await api.mark('two');
    api.speak('a', 'b');
    api.pageSize = 2;
    expect(texts(await sr.getSpeech({ limit: 1 }))).toEqual(['a']);
    expect(reads(api.calls)).toEqual(['list 0', 'list 2']);
  });

  it('still says that speech before what it returns was dropped', async () => {
    const { api, sr } = setup();
    api.speak('gone', 'kept', 'more');
    api.dropOldest(1);
    await expect(sr.getSpeech({ limit: 1 })).rejects.toThrow(SpeechTruncatedError);
    expect(texts(await sr.getSpeech({ limit: 1, allowTruncated: true }))).toEqual(['kept']);
  });

  it.each([0, -1, 1.5, NaN, Infinity])('rejects a limit of %s before reading', async (limit) => {
    const { api, sr } = setup();
    api.speak('a', 'b', 'c');
    await expect(sr.getSpeech({ limit })).rejects.toThrow(RangeError);
    expect(api.calls).toEqual([]);
  });
});

describe('waitForOutput', () => {
  it('finds speech that arrived before the call', async () => {
    const { api, sr } = setup();
    api.speak('Submit, button');
    expect(await sr.waitForOutput('Submit, button')).toMatchObject({ seq: 1 });
  });

  it('reads the buffer once, then waits on the live feed until speech arrives', async () => {
    const { api, clock, sr } = setup();
    api.speak('Name, edit');
    clock.at(300, () => api.speak('Dialog, Settings'));
    expect(await sr.waitForOutput(/dialog/i)).toMatchObject({ text: 'Dialog, Settings' });
    expect(clock.now()).toBe(300);
    expect(api.calls).toEqual(['list 0', 'stream 1']);
    expect(api.openStreams).toBe(0);
  });

  it('does not open the live feed for speech already there', async () => {
    const { api, sr } = setup();
    api.speak('Submit, button');
    await sr.waitForOutput('Submit');
    expect(api.calls.some((c) => c.startsWith('stream'))).toBe(false);
  });

  it('reconnects after a lost connection without losing or repeating speech', async () => {
    const { api, clock, sr } = setup();
    clock.at(100, () => api.speak('one'));
    clock.at(200, () => {
      api.dropStreams(new Error('network'));
      api.speak('two');
    });
    const found = await sr
      .waitForSequence(['one', 'two', 'three'], { timeout: 1000 })
      .catch((e: unknown) => e);
    expect(found).toBeInstanceOf(SpeechTimeoutError);
    expect(texts((found as SpeechTimeoutError).entries)).toEqual(['one', 'two']);
    expect(api.calls.filter((c) => c.startsWith('stream'))).toEqual(['stream 0', 'stream 1']);
    expect(api.openStreams).toBe(0);
  });

  it('closes the live feed on a timeout', async () => {
    const { api, sr } = setup();
    await expect(sr.waitForOutput('never', { timeout: 100 })).rejects.toThrow(SpeechTimeoutError);
    expect(api.openStreams).toBe(0);
  });

  it('matches strings, regexes (any flags) and predicates; normalize ignores case and spaces', async () => {
    const { api, sr } = setup();
    api.speak('Name,   EDIT,  blank');
    await expect(sr.waitForOutput('name, edit', { since: 0, timeout: 0 })).rejects.toThrow(
      SpeechTimeoutError,
    );
    expect(await sr.waitForOutput('name, edit', { since: 0, normalize: true })).toBeTruthy();
    expect(await sr.waitForOutput(/^name, edit/g, { since: 0, normalize: true })).toBeTruthy();
    expect(await sr.waitForOutput((e) => e.text.endsWith('blank'), { since: 0 })).toBeTruthy();
  });

  it('waits for whole words, case ignored, and moves the cursor to them', async () => {
    const { api, clock, sr } = setup();
    api.speak('Saved');
    clock.at(100, () => api.speak('save, button'));
    expect(await sr.waitForOutput({ words: 'Save' })).toMatchObject({ seq: 2 });
    expect(sr.cursor()).toBe(2);
  });

  it('looks for whole words in one entry, and names them on a timeout', async () => {
    const { api, sr } = setup();
    api.speak('Save', 'settings');
    const error = await sr
      .waitForOutput({ words: 'Save settings' }, { timeout: 100 })
      .catch((e: unknown) => e);
    expect((error as SpeechTimeoutError).reason).toBe(
      'No speech matched words "Save settings" within 100 ms',
    );
  });

  it('rejects an object that is no pattern before asking the bridge', async () => {
    const { api, sr } = setup();
    const bad = { word: 'Save' } as never;
    await expect(sr.waitForOutput(bad)).rejects.toThrow(TypeError);
    await expect(sr.waitForSequence(['a', bad])).rejects.toThrow(TypeError);
    expect(api.calls).toEqual([]);
  });

  it('never matches markers', async () => {
    const { sr } = setup();
    await sr.mark('Submit');
    await expect(sr.waitForOutput('Submit', { timeout: 100 })).rejects.toThrow(SpeechTimeoutError);
  });

  it('times out with the speech seen and leaves the cursor', async () => {
    const { api, clock, sr } = setup();
    api.speak('one');
    clock.at(100, () => api.speak('two'));
    const error = await sr.waitForOutput('three', { timeout: 1000 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SpeechTimeoutError);
    expect((error as SpeechTimeoutError).reason).toBe('No speech matched "three" within 1000 ms');
    expect((error as SpeechTimeoutError).message).toBe(
      'No speech matched "three" within 1000 ms. Speech seen (2):\n  #1 one\n  #2 two',
    );
    expect(texts((error as SpeechTimeoutError).entries)).toEqual(['one', 'two']);
    expect(clock.now()).toBe(1000);
    expect(sr.cursor()).toBe(0);
  });

  it('rejects an empty string', async () => {
    const { sr } = setup();
    await expect(sr.waitForOutput('')).rejects.toThrow(TypeError);
  });

  it('searches all unread pages and limits only the timeout history', async () => {
    const { sr, total } = setupWithLargeBuffer();

    expect(await sr.waitForOutput('Start', { timeout: 0 })).toMatchObject({ seq: 1 });
    const error = await sr.waitForOutput('never', { timeout: 0 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SpeechTimeoutError);
    const { entries } = error as SpeechTimeoutError;
    expect(entries).toHaveLength(API_LIMITS.wait.seen);
    expect(entries[0]?.seq).toBe(total - API_LIMITS.wait.seen + 1);
    expect(entries.at(-1)?.seq).toBe(total);
  });

  it('keeps only the last speech seen in the timeout error', async () => {
    const { api, sr } = setup();
    const total = API_LIMITS.wait.seen + 50;
    for (let i = 1; i <= total; i++) api.speak(`line ${i}`);
    const error = await sr
      .waitForOutput('never', { since: 0, timeout: 0 })
      .catch((e: unknown) => e);
    const { entries } = error as SpeechTimeoutError;
    expect(entries).toHaveLength(API_LIMITS.wait.seen);
    expect(entries[0]?.text).toBe('line 51');
    expect(entries.at(-1)?.text).toBe(`line ${total}`);
  });
});

describe('waitForSequence', () => {
  it('finds the matches in order with others in between, across polls', async () => {
    const { api, clock, sr } = setup();
    api.speak('Settings', 'noise');
    clock.at(200, () => api.speak('dialog', 'Close, button'));
    const found = await sr.waitForSequence(['Settings', /close/i]);
    expect(texts(found)).toEqual(['Settings', 'Close, button']);
    expect(sr.cursor()).toBe(4);
  });

  it('mixes whole words with the other matches', async () => {
    const { api, sr } = setup();
    api.speak('Settings', 'Saved', 'save, button', 'Close');
    const matches = ['Settings', { words: 'Save' }, /^Close/, () => true];
    const error = await sr.waitForSequence(matches, { timeout: 0 }).catch((e: unknown) => e);
    expect((error as SpeechTimeoutError).reason).toContain('Only 3 of 4');
    expect(texts(await sr.waitForSequence(matches.slice(0, 3)))).toEqual([
      'Settings',
      'save, button',
      'Close',
    ]);
    const next = await sr
      .waitForSequence([{ words: 'Open' }], { timeout: 0 })
      .catch((e: unknown) => e);
    expect((next as SpeechTimeoutError).reason).toContain('(next: words "Open")');
  });

  it('needs a separate entry for each match and reports progress on timeout', async () => {
    const { api, sr } = setup();
    api.speak('a b');
    const error = await sr.waitForSequence(['a', 'b'], { timeout: 100 }).catch((e: unknown) => e);
    expect((error as SpeechTimeoutError).reason).toBe(
      'Only 1 of 2 matches occurred in order (next: "b") within 100 ms',
    );
  });
});

describe('times', () => {
  it.each([NaN, -1])('refuses %s as a time, before anything is asked or run', async (bad) => {
    const { api, sr } = setup();
    const fn = vi.fn();
    const calls: [string, Promise<unknown>][] = [
      ['timeout', sr.waitForOutput('x', { timeout: bad })],
      ['timeout', sr.waitForSequence(['x'], { timeout: bad })],
      ['timeout', sr.waitForSilence({ timeout: bad })],
      ['quietFor', sr.waitForSilence({ quietFor: bad })],
      ['firstWithin', sr.waitForSilence({ firstWithin: bad })],
      ['timeout', sr.record(fn, { timeout: bad })],
      ['quietFor', sr.record(fn, { quietFor: bad })],
      ['firstWithin', sr.record(fn, { firstWithin: bad })],
      ['timeout', sr.waitForReady({ timeout: bad })],
    ];
    for (const [name, call] of calls) {
      await expect(call).rejects.toThrow(RangeError);
      await expect(call).rejects.toThrow(name);
    }
    expect(api.calls).toEqual([]);
    expect(fn).not.toHaveBeenCalled();
  });

  it('waits without a limit with Infinity', async () => {
    const { api, clock, sr } = setup();
    clock.at(3_000_000_000, () => api.speak('late'));
    expect(await sr.waitForOutput('late', { timeout: Infinity })).toMatchObject({ text: 'late' });
  });
});

describe('cancelling', () => {
  const reason = new Error('the caller gave up');

  /** On real time, so a wait stays open until it is cancelled. */
  function live() {
    const api = new FakeBridgeApi();
    const cursor = new SpeechCursor();
    api.clock = new SystemClock();
    const sr = new SpeechCaptureService({ api, clock: api.clock, cursor, warn: () => undefined });
    return { api, sr, controller: new AbortController() };
  }

  it.each([
    [
      'waitForOutput',
      (sr: SpeechCaptureService, signal: AbortSignal) =>
        sr.waitForOutput('never', { timeout: 60_000, signal }),
    ],
    [
      'waitForSequence',
      (sr: SpeechCaptureService, signal: AbortSignal) =>
        sr.waitForSequence(['one', 'never'], { timeout: 60_000, signal }),
    ],
    [
      'waitForSilence',
      (sr: SpeechCaptureService, signal: AbortSignal) =>
        sr.waitForSilence({ quietFor: 60_000, timeout: 60_000, signal }),
    ],
    [
      'record',
      (sr: SpeechCaptureService, signal: AbortSignal) =>
        sr.record(() => {}, { firstWithin: 60_000, timeout: 60_000, signal }),
    ],
  ])('ends %s while it follows the live feed, and keeps the cursor', async (_name, wait) => {
    const { api, sr, controller } = live();
    api.speak('one');
    const waiting = wait(sr, controller.signal);
    await vi.waitFor(() => expect(api.openStreams).toBe(1));
    const calls = api.calls.length;
    controller.abort(reason);
    await expect(waiting).rejects.toBe(reason);
    expect(api.openStreams).toBe(0);
    expect(sr.cursor()).toBe(0);
    // No read "before it says no" for a caller that has gone.
    expect(api.calls).toHaveLength(calls);
  });

  it('ends waitForReady between two polls', async () => {
    const { api, sr, controller } = live();
    api.state = 'starting';
    const waiting = sr.waitForReady({ timeout: 60_000, signal: controller.signal });
    await vi.waitFor(() => expect(api.calls).toContain('status'));
    controller.abort(reason);
    await expect(waiting).rejects.toBe(reason);
  });

  it("doesn't run record's function for a signal that has aborted", async () => {
    const { api, sr } = live();
    const fn = vi.fn();
    const signal = AbortSignal.abort(reason);
    await expect(sr.record(fn, { signal })).rejects.toBe(reason);
    expect(fn).not.toHaveBeenCalled();
    expect(api.calls).toEqual([]);
  });

  it('rejects record once its function returned, if aborted while it ran', async () => {
    const { api, sr, controller } = live();
    let returned = false;
    const recording = sr.record(
      async () => {
        controller.abort(reason);
        await Promise.resolve();
        api.speak('said');
        returned = true;
      },
      { signal: controller.signal },
    );
    await expect(recording).rejects.toBe(reason);
    expect(returned).toBe(true);
    expect(sr.cursor()).toBe(0);
  });

  it('stops reading pages once aborted', async () => {
    const { api, sr, controller } = live();
    api.speak('a', 'b', 'c');
    api.pageSize = 1;
    const list = api.listPage.bind(api);
    api.listPage = (query) => {
      controller.abort(reason);
      return list(query);
    };
    await expect(sr.getSpeech({ signal: controller.signal })).rejects.toBe(reason);
    expect(api.calls).toEqual(['list 0']);
  });
});

describe('waitForSilence', () => {
  it('waits quietFor after the last new speech, counted from the call', async () => {
    const { api, clock, sr } = setup();
    api.speak('old, already there');
    clock.at(200, () => api.speak('late'));
    await sr.waitForSilence({ quietFor: 500 });
    expect(clock.now()).toBe(700);
    expect(api.openStreams).toBe(0);
  });

  it('returns after quietFor when nothing is said', async () => {
    const { clock, sr } = setup();
    await sr.waitForSilence({ quietFor: 300 });
    expect(clock.now()).toBe(300);
  });

  it('ignores markers and times out while speech goes on', async () => {
    const { api, clock, sr } = setup();
    for (let t = 100; t <= 2000; t += 100) clock.at(t, () => api.speak(`tick ${t}`));
    clock.at(50, () => void sr.mark('m'));
    const error = await sr
      .waitForSilence({ quietFor: 300, timeout: 1000 })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SpeechTimeoutError);
    expect((error as SpeechTimeoutError).entries.every((e) => e.kind === 'speech')).toBe(true);
  });

  it('keeps only the last speech seen in the timeout error', async () => {
    const { api, clock, sr } = setup();
    const total = API_LIMITS.wait.seen + 50;
    for (let i = 1; i <= total; i++) clock.at(1 + i * 0.01, () => api.speak(`line ${i}`));
    const error = await sr.waitForSilence({ quietFor: 500, timeout: 100 }).catch((e: unknown) => e);
    const { entries } = error as SpeechTimeoutError;
    expect(entries).toHaveLength(API_LIMITS.wait.seen);
    expect(entries.at(-1)?.text).toBe(`line ${total}`);
  });
});

describe('waitForSilence for speech after a point', () => {
  /** Lets the feed's replay arrive before virtual time moves on. */
  const connect = (clock: FakeClock) => clock.at(1, () => {});

  it('waits for the first speech after since, then for the quiet', async () => {
    const { api, clock, sr } = setup();
    clock.at(1500, () => api.speak('Saved'));
    expect(await sr.waitForSilence({ since: 0 })).toEqual({ status: 'silent' });
    expect(clock.now()).toBe(2000);
  });

  it('counts speech that came after since before the call, and leaves the cursor', async () => {
    const { api, clock, sr } = setup();
    api.speak('earlier', 'Saved');
    connect(clock);
    expect(await sr.waitForSilence({ since: 1 })).toEqual({ status: 'silent' });
    // Quiet counted from the replay (at the 1 ms tick). No status read: `since` is given.
    expect(clock.now()).toBe(501);
    expect(api.calls.filter((call) => call === 'status')).toEqual([]);
    expect(sr.cursor()).toBe(0);
  });

  it.each([
    ['nothing', (_api: FakeBridgeApi) => {}],
    ['only a marker', (api: FakeBridgeApi) => void api.mark('step 2')],
  ])('reports no-speech when %s comes within firstWithin', async (_name, happen) => {
    const { api, clock, sr } = setup();
    api.speak('before');
    clock.at(100, () => happen(api));
    expect(await sr.waitForSilence({ since: 1 })).toEqual({ status: 'no-speech' });
    expect(clock.now()).toBe(2000);
  });

  it('with firstWithin alone, counts only speech after the call', async () => {
    const { api, clock, sr } = setup();
    api.speak('earlier');
    expect(await sr.waitForSilence({ firstWithin: 800 })).toEqual({ status: 'no-speech' });
    expect(clock.now()).toBe(800);
    clock.at(1500, () => api.speak('Saved'));
    expect(await sr.waitForSilence({ firstWithin: 800 })).toEqual({ status: 'silent' });
    expect(clock.now()).toBe(2000);
  });

  it.each([
    [14_000, 'silent', 14_500],
    [undefined, 'no-speech', 15_000],
  ])('gives a long firstWithin its time by default (speech at %s)', async (at, status, end) => {
    const { api, clock, sr } = setup();
    if (at !== undefined) clock.at(at, () => api.speak('Saved'));
    expect(await sr.waitForSilence({ since: 0, firstWithin: 15_000 })).toEqual({ status });
    expect(clock.now()).toBe(end);
  });

  it.each([0, 100, 1999])(
    'gives no verdict when timeout %i ends before firstWithin passed',
    async (timeout) => {
      const { sr } = setup();
      const error = await sr.waitForSilence({ since: 0, timeout }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(SpeechTimeoutError);
      expect(error).toMatchObject({ entries: [], truncated: false });
      expect((error as Error).message).toContain(
        `No speech seen within ${timeout} ms, less than the 2000 ms the first speech may take`,
      );
    },
  );

  it('reports no-speech when the timeout is exactly firstWithin', async () => {
    const { sr } = setup();
    expect(await sr.waitForSilence({ since: 0, timeout: 2000 })).toEqual({ status: 'no-speech' });
  });

  it('times out with the speech when it goes on', async () => {
    const { api, clock, sr } = setup();
    api.speak('replayed');
    for (let t = 100; t <= 2000; t += 100) clock.at(t, () => api.speak(`tick ${t}`));
    const error = await sr
      .waitForSilence({ since: 0, quietFor: 300, timeout: 1000 })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SpeechTimeoutError);
    expect(texts((error as SpeechTimeoutError).entries)[0]).toBe('replayed');
  });

  it('limits the timeout history when an early `since` leaves many pages to read', async () => {
    const { sr, total } = setupWithLargeBuffer();
    const error = await sr.waitForSilence({ since: 0, timeout: 0 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SpeechTimeoutError);
    const { entries } = error as SpeechTimeoutError;
    expect(entries).toHaveLength(API_LIMITS.wait.seen);
    expect(entries[0]?.seq).toBe(total - API_LIMITS.wait.seen + 1);
    expect(entries.at(-1)?.seq).toBe(total);
    expect(sr.cursor()).toBe(0);
  });

  it('counts speech the feed held back', async () => {
    const { api, clock, sr } = setup();
    api.stalled = true;
    clock.at(1500, () => api.speak('Saved'));
    expect(await sr.waitForSilence({ since: 0 })).toEqual({ status: 'silent' });
    // Found by the read at 2000, quiet from there.
    expect(clock.now()).toBe(2500);
  });

  it('is silent after speech that is left from a gap', async () => {
    const { api, clock, sr } = setup();
    api.speak('gone', 'kept');
    api.dropOldest(1);
    connect(clock);
    expect(await sr.waitForSilence({ since: 0 })).toEqual({ status: 'silent' });
  });

  it('gives no verdict, never no-speech, when speech was dropped and none is left', async () => {
    const { api, clock, sr } = setup();
    api.speak('gone');
    await api.mark('m');
    api.dropOldest(1);
    connect(clock);
    const error = await sr.waitForSilence({ since: 0 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SpeechTimeoutError);
    expect(error).toMatchObject({ truncated: true, entries: [] });
  });

  it('resolves silent without the new options', async () => {
    const { sr } = setup();
    expect(await sr.waitForSilence()).toEqual({ status: 'silent' });
  });
});

describe('record', () => {
  it('returns the speech while fn ran until silence, and moves the cursor to the end', async () => {
    const { api, clock, sr } = setup();
    api.speak('before');
    const { result, entries } = await sr.record(() => {
      api.speak('during');
      clock.at(100, () => api.speak('right after'));
      return 42;
    });
    expect(result).toBe(42);
    expect(texts(entries)).toEqual(['during', 'right after']);
    expect(sr.cursor()).toBe(3);
  });

  it('gives the speech as one text, joined with a space and without markers', async () => {
    const { api, sr } = setup();
    const recording = await sr.record(async () => {
      api.speak('Name, edit');
      await sr.mark('between');
      api.speak('blank');
    });
    expect(recording.text).toBe('Name, edit blank');
    expect(recording.text).toMatch(/Name.*blank/);
    expect(recording.utterances).toEqual(['Name, edit', 'blank']);
  });

  it('waits up to firstWithin for the first speech, then quietFor from it', async () => {
    const { api, clock, sr } = setup();
    clock.at(1500, () => api.speak('late'));
    const { entries } = await sr.record(() => undefined);
    expect(texts(entries)).toEqual(['late']);
    expect(clock.now()).toBe(2000);
  });

  it('ends empty after firstWithin when nothing is said', async () => {
    const { clock, sr } = setup();
    const recording = await sr.record(() => undefined);
    expect(recording).toMatchObject({ entries: [], utterances: [], text: '' });
    expect(clock.now()).toBe(2000);
    const start = clock.now();
    await sr.record(() => undefined, { firstWithin: 300 });
    expect(clock.now() - start).toBe(300);
  });

  it('moves the cursor past earlier speech when nothing is said', async () => {
    const { api, sr } = setup();
    api.speak('before');
    await sr.record(() => undefined);
    expect(sr.cursor()).toBe(1);
  });

  it('counts speech while fn ran as the first speech', async () => {
    const { api, clock, sr } = setup();
    // The fake clock jumps to the end of a sleep when nothing is due: a tick at 1 ms lets the
    // feed's replay of 'at once' arrive first.
    clock.at(1, () => undefined);
    const { entries } = await sr.record(() => api.speak('at once'), { quietFor: 300 });
    expect(texts(entries)).toEqual(['at once']);
    expect(clock.now()).toBe(301);
  });

  it('rejects with everything recorded when the speech does not pause', async () => {
    const { api, clock, sr } = setup();
    api.speak('before');
    for (let t = 100; t <= 2000; t += 100) clock.at(t, () => api.speak(`tick ${t}`));
    const error = await sr
      .record(() => api.speak('during'), { quietFor: 300, timeout: 1000 })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SpeechTimeoutError);
    expect((error as SpeechTimeoutError).reason).toBe(
      'Speech did not pause for 300 ms within 1000 ms',
    );
    const recorded = texts((error as SpeechTimeoutError).entries);
    expect(recorded.slice(0, 2)).toEqual(['during', 'tick 100']);
    expect(recorded).not.toContain('before');
    expect(sr.cursor()).toBe(0);
  });

  /** Says `text` once, right after the first read of the buffer: after the silence was confirmed. */
  const speakAfterFirstRead = (api: FakeBridgeApi, text: string) => {
    const list = api.listPage.bind(api);
    let said = false;
    api.listPage = async (query) => {
      const page = await list(query);
      if (!said) api.speak(text);
      said = true;
      return page;
    };
  };

  it('leaves out speech that came after its verdict, for the next wait', async () => {
    const { api, clock, sr } = setup();
    api.speak('before');
    // A tick at 1 ms lets the feed hand over 'during' first (see 'counts speech while fn ran'), so
    // the first read of the buffer confirms the silence.
    clock.at(1, () => undefined);
    speakAfterFirstRead(api, 'late');
    const recording = await sr.record(() => api.speak('during'));
    expect(texts(recording.entries)).toEqual(['during']);
    expect(recording.text).toBe('during');
    expect(sr.cursor()).toBe(2);
    expect((await sr.waitForOutput('late', { timeout: 0 })).seq).toBe(3);
  });

  it('rejects with only the speech its verdict saw when the speech does not pause', async () => {
    const { api, clock, sr } = setup();
    api.speak('before');
    for (let t = 100; t <= 1000; t += 100) clock.at(t, () => api.speak(`tick ${t}`));
    speakAfterFirstRead(api, 'late');
    const error = await sr
      .record(() => api.speak('during'), { quietFor: 300, timeout: 1000 })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SpeechTimeoutError);
    const recorded = texts((error as SpeechTimeoutError).entries);
    expect(recorded.at(-1)).toBe('tick 1000');
    expect(recorded).not.toContain('late');
  });
});

describe('record while the speech is cleared', () => {
  it.each([[undefined], ['none' as const]])(
    'keeps what it received (session: %s)',
    async (session) => {
      const { api, clock, sr } = setup();
      api.speak('before');
      clock.at(100, () => api.speak('one'));
      clock.at(200, () => void api.clear(session));
      clock.at(300, () => api.speak('two'));
      clock.at(400, () => void api.clear(session));
      const recording = await sr.record(() => undefined);
      expect(texts(recording.entries)).toEqual(['one', 'two']);
      expect(recording.truncated).toBe(false);
      expect(clock.now()).toBe(800);
      expect(sr.cursor()).toBe(3);
    },
  );

  it('keeps what it received in the error when the speech does not pause', async () => {
    const { api, clock, sr } = setup();
    for (let t = 100; t <= 1000; t += 100) clock.at(t, () => api.speak(`tick ${t}`));
    clock.at(550, () => void api.clear());
    const error = await sr
      .record(() => undefined, { quietFor: 300, timeout: 1000 })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ truncated: false });
    expect(texts((error as SpeechTimeoutError).entries)[0]).toBe('tick 100');
  });

  it('is complete when the buffer drops speech it has received', async () => {
    const { api, clock, sr } = setup();
    clock.at(100, () => api.speak('one', 'two'));
    clock.at(200, () => api.dropOldest(2));
    const recording = await sr.record(() => undefined);
    expect(texts(recording.entries)).toEqual(['one', 'two']);
    expect(recording.truncated).toBe(false);
  });

  it('keeps what it received before a restart, and says that some may be missing', async () => {
    const { api, clock, sr } = setup();
    clock.at(100, () => api.speak('old run'));
    clock.at(200, () => {
      api.restart();
      api.speak('new run');
    });
    const recording = await sr.record(() => undefined);
    expect(texts(recording.entries)).toEqual(['old run', 'new run']);
    expect(recording.truncated).toBe(true);
  });

  it('repeats nothing after the live feed reconnected', async () => {
    const { api, clock, sr } = setup();
    clock.at(100, () => api.speak('one'));
    clock.at(200, () => {
      api.dropStreams(new Error('network'));
      api.speak('two');
    });
    const recording = await sr.record(() => undefined, { quietFor: 1000 });
    expect(texts(recording.entries)).toEqual(['one', 'two']);
    expect(recording.truncated).toBe(false);
  });

  it.each<[string, (api: FakeBridgeApi, clock: FakeClock) => unknown, string[]]>([
    ['nothing follows', (api) => (api.speak('lost'), api.clear()), []],
    ['a scoped clear', (api) => (api.speak('lost'), api.clear('none')), []],
    [
      'speech follows',
      async (api, clock) => {
        api.speak('lost');
        await api.clear();
        clock.at(50, () => api.speak('kept'));
      },
      ['kept'],
    ],
  ])('says that speech cleared while fn ran is missing: %s', async (_name, fn, kept) => {
    const { api, clock, sr } = setup();
    api.speak('before');
    const recording = await sr.record(async () => void (await fn(api, clock)));
    expect(texts(recording.entries)).toEqual(kept);
    expect(recording.truncated).toBe(true);
  });

  it.each<[string, (api: FakeBridgeApi) => unknown]>([
    ['a clear before anything was said', (api) => api.clear()],
    ['markers', (api) => api.mark('one').then(() => api.mark('two'))],
  ])('is complete after %s', async (_name, fn) => {
    const { api, clock, sr } = setup();
    api.speak('before');
    const recording = await sr.record(async () => {
      await fn(api);
      clock.at(50, () => api.speak('said'));
    });
    expect(texts(recording.entries)).toEqual(['said']);
    expect(recording.truncated).toBe(false);
  });

  it('is complete when speech comes between the status and the read that confirm the silence', async () => {
    const { api, sr } = setup();
    api.speak('before');
    const status = api.status.bind(api);
    let asked = 0;
    api.status = async (call) => {
      const answer = await status(call);
      // The first call reads where the recording starts.
      if (++asked === 2) {
        api.speak('late');
        await api.mark('m');
      }
      return answer;
    };
    const recording = await sr.record(() => undefined);
    expect(texts(recording.entries)).toEqual(['late']);
    expect(recording.truncated).toBe(false);
  });

  it('claims no gap on a bridge that does not tell the highest seq', async () => {
    const { api, clock, sr } = setup();
    omitHeadSeq(api);
    api.speak('a', 'b');
    await api.clear();
    clock.at(50, () => api.speak('c'));
    const recording = await sr.record(() => undefined);
    expect(texts(recording.entries)).toEqual(['c']);
    expect(recording.truncated).toBe(false);
  });

  it('holds more than the error history of a wait', async () => {
    const { api, clock, sr } = setup();
    clock.at(1, () => api.speak(...Array.from({ length: 1500 }, (_, i) => `line ${i}`)));
    const recording = await sr.record(() => undefined);
    expect(recording.entries).toHaveLength(1500);
  });
});

describe('bridge not observable', () => {
  /** A silent step on the virtual clock, so the feed is open before the bridge goes down. */
  const goDownAt = (api: FakeBridgeApi, clock: FakeClock, ms: number) => {
    clock.at(1, () => {});
    clock.at(ms, () => api.goDown());
  };

  const waits: [string, (sr: SpeechCaptureService) => Promise<unknown>][] = [
    ['waitForSilence', (sr) => sr.waitForSilence({ quietFor: 1000 })],
    ['waitForSilence with since', (sr) => sr.waitForSilence({ since: 0, firstWithin: 1000 })],
    ['waitForOutput', (sr) => sr.waitForOutput('never', { timeout: 1000 })],
    ['waitForSequence', (sr) => sr.waitForSequence(['never'], { timeout: 1000 })],
    ['record', (sr) => sr.record(() => {}, { firstWithin: 1000 })],
  ];

  it.each(waits)('%s rejects when the bridge goes down while it waits', async (_name, wait) => {
    const { api, clock, sr } = setup();
    goDownAt(api, clock, 300);
    await expect(wait(sr)).rejects.toThrow(BridgeUnreachableError);
    expect(api.openStreams).toBe(0);
    expect(sr.cursor()).toBe(0);
  });

  it.each(waits)('%s rejects when the feed never connects', async (_name, wait) => {
    const { api, clock, sr } = setup();
    clock.at(0, () => api.goDown());
    await expect(wait(sr)).rejects.toThrow(BridgeUnreachableError);
  });

  it('waitForSilence finds speech the feed held back, and counts the quiet from there', async () => {
    const { api, clock, sr } = setup();
    api.stalled = true;
    clock.at(200, () => api.speak('late'));
    await sr.waitForSilence({ quietFor: 500 });
    // Read at 500 (finds it), quiet until 1000.
    expect(clock.now()).toBe(1000);
  });

  it('waitForSilence times out when held-back speech goes on to the end', async () => {
    const { api, clock, sr } = setup();
    api.stalled = true;
    for (let at = 100; at <= 1000; at += 100) clock.at(at, () => api.speak(`tick ${at}`));
    const error = await sr
      .waitForSilence({ quietFor: 300, timeout: 1000 })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SpeechTimeoutError);
    expect(texts((error as SpeechTimeoutError).entries)).toContain('tick 1000');
  });

  it('record returns speech the feed held back, also a later one', async () => {
    const { api, clock, sr } = setup();
    api.stalled = true;
    clock.at(100, () => api.speak('first'));
    clock.at(2200, () => api.speak('second'));
    const { entries } = await sr.record(() => {});
    expect(texts(entries)).toEqual(['first', 'second']);
  });

  it('waitForOutput finds a match the feed held back and moves the cursor to it', async () => {
    const { api, clock, sr } = setup();
    api.stalled = true;
    clock.at(100, () => api.speak('Saved'));
    expect((await sr.waitForOutput('Saved', { timeout: 1000 })).seq).toBe(1);
    expect(clock.now()).toBe(1000);
    expect(sr.cursor()).toBe(1);
  });

  it('waitForSequence reports the part the feed held back', async () => {
    const { api, clock, sr } = setup();
    api.speak('one');
    api.stalled = true;
    clock.at(100, () => api.speak('other'));
    await expect(sr.waitForSequence(['one', 'two'], { timeout: 1000 })).rejects.toThrow(
      /Only 1 of 2[^]*other/,
    );
  });

  it('keeps to the session it resolved, also in the last read', async () => {
    const { api, clock, sr } = setup();
    await sr.startSession('one');
    api.stalled = true;
    clock.at(100, () => void api.startSession({ name: 'two' }));
    clock.at(200, () => api.speak('Saved'));
    await expect(sr.waitForOutput('Saved', { session: 'current', timeout: 1000 })).rejects.toThrow(
      SpeechTimeoutError,
    );
    expect(api.calls.filter((c) => c.startsWith('list'))).toEqual([
      'list 0 session=1',
      'list 0 session=1',
    ]);
  });

  it('says that speech was dropped, when only the last read sees it', async () => {
    const { api, clock, sr } = setup();
    api.stalled = true;
    // The feed is open when the speech is dropped, so its connection doesn't report the gap.
    clock.at(1, () => {});
    clock.at(100, () => {
      api.speak('gone', 'kept');
      api.dropOldest(1);
    });
    await expect(sr.waitForOutput('never', { timeout: 1000 })).rejects.toMatchObject({
      truncated: true,
    });
  });

  it('waitForSilence is not held up by a gap that a scoped clear leaves behind', async () => {
    const { api, clock, sr } = setup();
    api.speak('a', 'b');
    api.dropOldest(1);
    await sr.clear({ session: 'none' });
    omitHeadSeq(api);
    await sr.waitForSilence({ quietFor: 500 });
    expect(clock.now()).toBe(500);
    expect(api.calls).toContain('list 0');

    // An explicit since includes the dropped entry, so the wait cannot rule out speech.
    await expect(sr.waitForSilence({ since: 0 })).rejects.toMatchObject({ truncated: true });
  });

  it('reads once with timeout 0', async () => {
    const { api, sr } = setup();
    await expect(sr.waitForOutput('never', { timeout: 0 })).rejects.toThrow(SpeechTimeoutError);
    expect(api.calls).toEqual(['list 0']);
    api.calls.length = 0;
    await expect(sr.waitForSilence({ timeout: 0 })).rejects.toThrow(SpeechTimeoutError);
    expect(api.calls).toEqual(['status', 'list 0']);
  });

  it('reads again when the first read started before the time was up', async () => {
    const { api, clock, sr } = setup();
    const list = api.listPage.bind(api);
    let first = true;
    api.listPage = async (query) => {
      const page = await list(query);
      if (first) {
        first = false;
        // Spoken after the read looked, and the answer takes longer than the timeout.
        api.speak('Saved');
        await clock.sleep(200);
      }
      return page;
    };
    expect((await sr.waitForOutput('Saved', { timeout: 100 })).seq).toBe(1);
    expect(api.calls.filter((c) => c.startsWith('stream'))).toEqual([]);
  });
});

describe('speech dropped from the bridge buffer', () => {
  /** The error a wait rejected with. */
  const failure = (promise: Promise<unknown>) =>
    promise.then(
      () => {
        throw new Error('expected a timeout');
      },
      (error: unknown) => error as SpeechTimeoutError,
    );

  it('says so when a wait times out after reading a truncated buffer', async () => {
    const { api, sr } = setup();
    api.speak('one', 'two', 'three');
    api.dropOldest(2);
    const error = await failure(sr.waitForOutput('never', { since: 0, timeout: 100 }));
    expect(error).toBeInstanceOf(SpeechTimeoutError);
    expect(error.truncated).toBe(true);
    expect(error.reason).toBe(`No speech matched "never" within 100 ms; ${TRUNCATED_HINT}`);
    expect(texts(error.entries)).toEqual(['three']);
  });

  it('keeps the plain message when nothing was dropped', async () => {
    const { api, sr } = setup();
    api.speak('one');
    const error = await failure(sr.waitForOutput('never', { timeout: 100 }));
    expect(error.truncated).toBe(false);
    expect(error.reason).toBe('No speech matched "never" within 100 ms');
  });

  it('says so for a sequence too', async () => {
    const { api, sr } = setup();
    api.speak('one', 'two');
    api.dropOldest(1);
    const error = await failure(sr.waitForSequence(['one', 'two'], { since: 0, timeout: 100 }));
    expect(error.truncated).toBe(true);
  });

  it('notices entries dropped while the live feed reconnected', async () => {
    const { api, clock, sr } = setup();
    clock.at(100, () => api.speak('one'));
    clock.at(200, () => {
      api.dropStreams(new Error('network'));
      api.speak('two', 'three');
      api.dropOldest(2);
    });
    const error = await failure(sr.waitForOutput('never', { timeout: 1000 }));
    expect(error.truncated).toBe(true);
    expect(texts(error.entries)).toEqual(['one', 'three']);
  });

  it('still finds a match that survived', async () => {
    const { api, sr } = setup();
    api.speak('one', 'Submit, button');
    api.dropOldest(1);
    await expect(sr.waitForOutput('Submit', { since: 0 })).resolves.toMatchObject({ seq: 2 });
  });

  it('makes getSpeech and getText throw, with what is left, unless allowTruncated', async () => {
    const { api, sr } = setup();
    api.speak('one', 'two', 'three');
    api.dropOldest(1);
    const error = await sr.getSpeech({ since: 0 }).then(
      () => {
        throw new Error('expected SpeechTruncatedError');
      },
      (e: unknown) => e as SpeechTruncatedError,
    );
    expect(error).toBeInstanceOf(SpeechTruncatedError);
    expect(error.message).toBe(
      `Speech after seq 0 is incomplete: ${TRUNCATED_HINT}. Pass allowTruncated: true to read what is left.`,
    );
    expect(texts(error.entries)).toEqual(['two', 'three']);
    await expect(sr.getText({ since: 0 })).rejects.toBeInstanceOf(SpeechTruncatedError);

    expect(texts(await sr.getSpeech({ since: 0, allowTruncated: true }))).toEqual(['two', 'three']);
    expect(await sr.getText({ since: 0, allowTruncated: true, separator: ' ' })).toBe('two three');
  });

  it('reads normally when the speech asked for is complete', async () => {
    const { api, sr } = setup();
    api.speak('one', 'two', 'three');
    api.dropOldest(1);
    // Everything after seq 1 is still there.
    expect(texts(await sr.getSpeech({ since: 1 }))).toEqual(['two', 'three']);
  });

  it('ignores drops before recording from a buffer emptied by a scoped clear', async () => {
    const { api, sr } = setup();
    api.restart();
    api.speak('a', 'b');
    api.dropOldest(1);
    await sr.clear({ session: 'none' });

    const recording = await sr.record(() => api.speak('after'));
    expect(texts(recording.entries)).toEqual(['after']);
    expect(recording.truncated).toBe(false);
  });

  it('reports speech lost during a recording even when it started with an empty buffer', async () => {
    const { api, sr } = setup();
    api.restart();
    const recording = await sr.record(() => {
      api.speak('first', 'second');
      api.dropOldest(1);
    });
    expect(texts(recording.entries)).toEqual(['second']);
    expect(recording.truncated).toBe(true);
  });

  it('marks a recording whose speech was dropped before it was read', async () => {
    const { api, sr } = setup();
    api.speak('before');
    const recording = await sr.record(() => {
      api.speak('first', 'second');
      api.dropOldest(2);
    });
    expect(recording.truncated).toBe(true);
    expect(texts(recording.entries)).toEqual(['second']);

    const clean = await sr.record(() => api.speak('third'));
    expect(clean.truncated).toBe(false);
  });
});

describe('sessions', () => {
  it("session 'active' reads the current session, or everything without one", async () => {
    const { api, sr } = setup();
    api.speak('outside');
    expect(texts(await sr.getSpeech({ since: 0, session: 'active' }))).toEqual(['outside']);
    await sr.startSession('task');
    api.speak('inside');
    expect(texts(await sr.getSpeech({ since: 0, session: 'active' }))).toEqual(['inside']);
    // Sent as is: the bridge resolves it, no status first.
    expect(api.calls.filter((c) => c.startsWith('list'))).toEqual([
      'list 0 session=active',
      'list 0 session=active',
    ]);
  });

  it("a wait with session 'active' keeps the session current when it starts", async () => {
    const { api, sr } = setup();
    api.speak('Submit outside');
    // None current: the whole buffer.
    expect((await sr.waitForOutput('Submit', { since: 0, session: 'active' })).text).toBe(
      'Submit outside',
    );
    await sr.startSession('task');
    api.speak('Submit inside');
    expect((await sr.waitForOutput('Submit', { since: 0, session: 'active' })).text).toBe(
      'Submit inside',
    );
    expect(api.calls).toContain('list 0 session=1');
  });

  it('startSession moves the cursor to the session start; reads and waits see only it', async () => {
    const { api, sr } = setup();
    api.speak('earlier test');
    const session = await sr.startSession('checkout', { run: 'nightly' });
    expect(session).toMatchObject({ id: 1, name: 'checkout', run: 'nightly', endedAt: null });
    expect(sr.cursor()).toBe(1);
    api.speak('Submit, button');
    expect(await sr.waitForOutput('Submit')).toMatchObject({ seq: 2, sessionId: 1 });
    expect(texts(await sr.getSpeech({ since: 0, session: 1 }))).toEqual(['Submit, button']);
    expect(api.calls).toContain('list 0 session=1');
  });

  it('startSession moves the cursor to the startSeq the bridge reports', async () => {
    const { api, sr } = setup();
    api.speak('old');
    const start = api.startSession.bind(api);
    api.startSession = async (request) => {
      api.speak('still the old test');
      const session = await start(request);
      api.speak('already the new one');
      return session;
    };
    await sr.startSession('next');
    expect(sr.cursor()).toBe(2);
    expect(texts(await sr.getSpeech())).toEqual(['already the new one']);
  });

  it('endSession and sessions', async () => {
    const { api, sr } = setup();
    await sr.startSession('one');
    api.speak('first');
    await sr.startSession('two');
    api.speak('second');
    await sr.endSession();
    const list = await sr.sessions();
    expect(list.currentId).toBeNull();
    expect(list.sessions.map((s) => [s.name, s.endedAt === null])).toEqual([
      ['two', false],
      ['one', false],
    ]);
    expect(api.calls).toEqual(['start one', 'start two', 'end', 'sessions']);
  });

  it('ends only the given session, if it is current', async () => {
    const { api, sr } = setup();
    await sr.startSession('one');
    await sr.startSession('two');
    expect(await sr.endSession({ session: 1 })).toBe(false);
    expect((await sr.sessions()).currentId).toBe(2);
    expect(await sr.endSession({ session: 2 })).toBe(true);
    expect((await sr.sessions()).currentId).toBeNull();
    expect(api.calls).toContain('end 2');
  });

  it.each([0, -1, 1.5, NaN])('refuses %s as a session id without asking', async (session) => {
    const { api, sr } = setup();
    await expect(sr.endSession({ session })).rejects.toThrow(RangeError);
    expect(api.calls).toEqual([]);
  });

  it('deleteSession deletes an ended session and keeps the cursor', async () => {
    const { api, sr } = setup();
    await sr.startSession('one');
    await sr.startSession('two');
    const cursor = sr.cursor();
    await sr.deleteSession(1);
    expect((await sr.sessions()).sessions.map((s) => s.name)).toEqual(['two']);
    expect(sr.cursor()).toBe(cursor);
    expect(api.calls).toEqual(['start one', 'start two', 'delete 1', 'sessions']);
    await expect(sr.deleteSession(2)).rejects.toMatchObject({ status: 400 });
  });

  it('a wait in a session only matches that session', async () => {
    const { api, sr } = setup();
    await sr.startSession('one');
    api.speak('Submit, button');
    await sr.startSession('two');
    await expect(
      sr.waitForOutput('Submit', { since: 0, session: 'current', timeout: 100 }),
    ).rejects.toThrow(SpeechTimeoutError);
    await expect(sr.getText({ since: 0, session: 7 })).rejects.toThrow(BridgeHttpError);
  });

  it("a wait keeps the session that was current when it started ('current' is resolved once)", async () => {
    const { api, clock, sr } = setup();
    await sr.startSession('one');
    clock.at(100, () => {
      void api.startSession({ name: 'two' }).then(() => api.speak('Submit, button'));
    });
    await expect(sr.waitForOutput('Submit', { session: 'current', timeout: 500 })).rejects.toThrow(
      SpeechTimeoutError,
    );
    expect(api.calls).toContain('stream 0 session=1');
  });

  it("a wait for 'current' without a current session rejects with NOT_FOUND", async () => {
    const { sr } = setup();
    const error: unknown = await sr
      .waitForOutput('x', { session: 'current' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BridgeHttpError);
    expect(error).toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });
});

describe('bridge restart', () => {
  /** A client whose cursor is at seq 3 of the first bridge run, then a restart. */
  async function restarted() {
    const { api, clock, sr } = setup();
    api.speak('a', 'b', 'c');
    await sr.waitForOutput('c');
    api.restart();
    return { api, clock, sr };
  }

  it('says that a read from the cursor spans a restart, until the cursor moves', async () => {
    const { api, sr } = await restarted();
    api.speak('x', 'y');
    await expect(sr.getSpeech()).rejects.toThrow(SpeechTruncatedError);
    await expect(sr.getText()).rejects.toThrow(/bridge restarted/);
    expect(texts(await sr.getSpeech({ allowTruncated: true }))).toEqual(['x', 'y']);
    expect((await sr.waitForOutput('y')).seq).toBe(1002);
    expect(await sr.getSpeech()).toEqual([]);
  });

  it('reads everything from 0 without a word about the restart', async () => {
    const { api, sr } = await restarted();
    api.speak('x');
    expect(texts(await sr.getSpeech({ since: 0 }))).toEqual(['x']);
  });

  it('reports a timed-out wait from before the restart as possibly incomplete', async () => {
    const { sr } = await restarted();
    await expect(sr.waitForOutput('never', { timeout: 100 })).rejects.toMatchObject({
      truncated: true,
    });
  });

  it.each<
    [string, (api: FakeBridgeApi) => void, Parameters<SpeechCaptureService['waitForSilence']>[0]]
  >([
    ['nothing is said', () => {}, {}],
    ['the new run speaks', (api) => api.speak('x'), {}],
    ['it waits for first speech', () => {}, { firstWithin: 1000 }],
    ['only a marker follows an old since', (api) => void api.mark('m'), { since: 1 }],
  ])('gives no silence verdict across a restart when %s', async (_name, then, options) => {
    const { api, clock, sr } = setup();
    // So the old run's cursor is clearly before the new run.
    api.speak('a', 'b');
    clock.at(1, () => {});
    clock.at(100, () => {
      api.restart();
      then(api);
    });
    const error = await sr.waitForSilence(options).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SpeechTimeoutError);
    expect(error).toMatchObject({ truncated: true });
    expect((error as Error).message).toContain('restarted');
    // The cause is known: no advice about the buffer.
    expect((error as Error).message).not.toContain('maxEntries');
  });

  it('sees a restart even when the buffer was empty', async () => {
    const { api, clock, sr } = setup();
    api.restart();
    clock.at(1, () => {});
    clock.at(100, () => api.restart());
    await expect(sr.waitForSilence()).rejects.toThrow(/restarted/);
  });

  it('is not misled by the gap of a scoped clear in a later run', async () => {
    const { api, sr } = setup();
    api.restart();
    api.speak('a', 'b');
    api.dropOldest(1);
    await sr.clear({ session: 'none' });
    omitHeadSeq(api);
    await expect(sr.waitForSilence()).resolves.toEqual({ status: 'silent' });
    expect(api.calls).toContain('list 1000');

    // An explicit since includes the dropped entry, so the wait cannot rule out speech.
    await expect(sr.waitForSilence({ since: 1000 })).rejects.toMatchObject({ truncated: true });
  });

  it('asks nothing extra when nothing is missing', async () => {
    const { api, sr } = setup();
    await sr.waitForSilence();
    expect(api.calls.filter((call) => call === 'status')).toHaveLength(1);
  });

  it('says that a recording across a restart is incomplete, also from an empty buffer', async () => {
    const { api, sr } = setup();
    api.restart();
    const recording = await sr.record(() => {
      api.restart();
      api.speak('x');
    });
    expect(texts(recording.entries)).toEqual(['x']);
    expect(recording.truncated).toBe(true);
  });

  it('a running wait follows the live feed into the new run', async () => {
    const { api, clock, sr } = setup();
    api.speak('a');
    await sr.waitForOutput('a');
    clock.at(100, () => {
      api.restart();
      api.speak('later');
    });
    expect(await sr.waitForOutput('later')).toMatchObject({ seq: 1001, text: 'later' });
  });

  it('record after a restart is complete: it starts in the new run', async () => {
    const { api, sr } = await restarted();
    const recording = await sr.record(() => api.speak('x'));
    expect(texts(recording.entries)).toEqual(['x']);
    expect(recording.truncated).toBe(false);
    expect(sr.cursor()).toBe(1001);
  });
});

describe('a cursor or since the bridge never handed out', () => {
  /** As after a restart with the clock set back: the cursor is above every `seq`. */
  function ahead() {
    const { api, clock, sr } = setup();
    api.speak('one', 'two');
    sr.setCursor(500);
    return { api, clock, sr };
  }

  it('moves the cursor back on a match, so the next wait does not find it again', async () => {
    const { sr } = ahead();
    expect((await sr.waitForOutput('one')).seq).toBe(1);
    expect(sr.cursor()).toBe(1);
    await expect(sr.waitForOutput('one', { timeout: 100 })).rejects.toThrow(SpeechTimeoutError);
  });

  it('starts over also when the wait times out', async () => {
    const { sr } = ahead();
    await expect(sr.waitForOutput('never', { timeout: 100 })).rejects.toThrow(SpeechTimeoutError);
    expect(sr.cursor()).toBe(0);
  });

  it('keeps a cursor of this run when only an explicit since is ahead', async () => {
    const { api, sr } = setup();
    api.speak('one', 'two');
    sr.setCursor(2);
    await sr.waitForOutput('one', { since: 500 });
    expect(sr.cursor()).toBe(2);
  });

  it('gives no silence verdict for such a since', async () => {
    const { sr } = ahead();
    await expect(sr.waitForSilence({ since: 500 })).rejects.toThrow(/restarted/);
  });

  it.each([
    ['heard something', ['three'], 3],
    ['heard nothing', [], 2],
  ])('moves the cursor back after a recording that %s', async (_name, spoken, cursor) => {
    const { api, sr } = ahead();
    await sr.record(() => api.speak(...spoken));
    expect(sr.cursor()).toBe(cursor);
    await expect(sr.waitForOutput('one', { timeout: 100 })).rejects.toThrow(SpeechTimeoutError);
  });

  it('moves the cursor back after a match found with an explicit since', async () => {
    const { sr } = ahead();
    await sr.waitForOutput('two', { since: 0 });
    expect(sr.cursor()).toBe(2);
  });

  it('keeps a cursor of this run after a match below it', async () => {
    const { api, sr } = setup();
    api.speak('one', 'two');
    sr.setCursor(2);
    await sr.waitForOutput('one', { since: 0 });
    expect(sr.cursor()).toBe(2);
  });
});

describe('version check', () => {
  it('needs no status call before the first request: every answer carries the version', async () => {
    const { api, sr } = setup();
    await sr.getSpeech();
    await sr.getSpeech();
    expect(api.calls).toEqual(['list 0', 'list 0']);
  });

  it('accepts another minor version and rejects another major version on any answer', async () => {
    const { api, sr } = setup();
    api.apiVersion = '1.7';
    await expect(sr.getSpeech()).resolves.toEqual([]);
    api.apiVersion = '2.0';
    const error = await sr.clear().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(IncompatibleBridgeError);
    expect(error).toMatchObject({ bridgeApiVersion: '2.0' });
    api.apiVersion = '1.0';
    await expect(sr.clear()).resolves.toBeUndefined();
  });
});

describe('waitForReady', () => {
  it('retries while unreachable, 503 or starting, then returns the status', async () => {
    const { api, clock, sr } = setup(new CancellableClock());
    api.failures = [
      new BridgeUnreachableError('http://vm:5151'),
      httpError(503, 'SERVICE_UNAVAILABLE', 'starting'),
    ];
    api.state = 'starting';
    clock.at(1500, () => (api.state = 'ready'));
    expect((await sr.waitForReady()).bridge.state).toBe('ready');
  });

  it('times out with the last reason, and does not retry other errors', async () => {
    const { api, sr } = setup(new CancellableClock());
    api.state = 'starting';
    await expect(sr.waitForReady({ timeout: 1000 })).rejects.toThrow(
      new BridgeNotReadyError('The bridge was not ready within 1000 ms: state is starting'),
    );
    api.failures = [httpError(500, 'INTERNAL', 'boom')];
    await expect(sr.waitForReady()).rejects.toThrow(BridgeHttpError);
  });

  it('cuts off a probe at the deadline, but gives each at least a second', async () => {
    for (const [timeout, probe] of [
      [5000, 5000],
      [0, 1000],
    ] as const) {
      const { api, clock, sr } = setup(new CancellableClock());
      // A bridge that never answers: only the probe's own signal ends the request.
      api.status = (options?: CallOptions) =>
        new Promise<never>((_, reject) => {
          options?.signal?.addEventListener('abort', () => reject(new Error('cut off')));
        });
      await expect(sr.waitForReady({ timeout })).rejects.toThrow(
        new BridgeNotReadyError(
          `The bridge was not ready within ${timeout} ms: it did not answer in time`,
        ),
      );
      expect(clock.now()).toBe(probe);
    }
  });

  it("asks once when the probe's timer fires a little before the deadline", async () => {
    // As Node's timers can, against `performance.now()`.
    class EarlyClock extends CancellableClock {
      override sleep(ms: number, signal?: AbortSignal): Promise<void> {
        return super.sleep(ms - 1, signal);
      }
    }
    const { api, sr } = setup(new EarlyClock());
    let probes = 0;
    api.status = (options?: CallOptions) => {
      probes += 1;
      return new Promise<never>((_, reject) => {
        options?.signal?.addEventListener('abort', () => reject(new Error('cut off')));
      });
    };
    await expect(sr.waitForReady({ timeout: 5000 })).rejects.toThrow(BridgeNotReadyError);
    expect(probes).toBe(1);
  });
});

describe('onSpeech', () => {
  it('delivers live speech; the cursor stays', async () => {
    const { api, sr } = setup();
    const log: string[] = [];
    const stop = sr.onSpeech((entry) => log.push(entry.text));
    await vi.waitFor(() => expect(api.openStreams).toBe(1));
    expect(api.calls).toEqual(['stream null']);
    api.speak('Submit, button');
    await vi.waitFor(() => expect(log).toEqual(['Submit, button']));
    expect(sr.cursor()).toBe(0);
    stop();
  });

  it('findMarker returns the newest marker with the label, or undefined', async () => {
    const { api, sr } = setup();
    await sr.mark('step');
    const newest = await sr.mark('step');
    expect(await sr.findMarker('step')).toEqual(newest);
    expect(await sr.findMarker('other')).toBeUndefined();
    expect(api.calls).toContain('latest marker other');
  });
});
