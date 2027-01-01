// What the `BridgeApi` port promises, run against its adapter on a real bridge and against the fake
// the other tests use, so the fake can't drift from the bridge.
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type {
  BridgeApi,
  KeyPress,
  SpeechFeedEvent,
} from '../src/application/ports/out/bridge-api.js';
import { readAll } from './fakes.js';

export interface Subject {
  /** The port, as the client of this name. Ask again for each call when two clients take turns. */
  api(clientName?: string): BridgeApi;
  /** Speech as from the screen reader; resolves once the bridge has it. */
  speak(...texts: string[]): Promise<void>;
  /** Runs `action` right after the next input is sent. */
  afterInput(action: () => void): void;
  /** Says `text` right after the next input is sent. */
  sayAfterInput(text: string): void;
  /** Cuts the connections of the open live feeds, as a network would. */
  dropFeeds(): void;
}

export interface SubjectOptions {
  /** Entries the bridge's buffer holds. */
  maxEntries?: number;
  /**
   * The Playwright server runs and a window of its browser is in front, until this many chords were
   * sent: then another window is. Without it, input has no such browser to go to.
   */
  browserForChords?: number;
}

const texts = (entries: { text: string }[]) => entries.map((e) => e.text);

const notFound = { name: 'BridgeHttpError', status: 404, code: 'NOT_FOUND', kind: 'not-found' };
const invalid = { name: 'BridgeHttpError', status: 400, code: 'INVALID_REQUEST', kind: 'rejected' };

export function bridgeApiContract(setup: (options?: SubjectOptions) => Promise<Subject>): void {
  /** The live feed, collecting what it delivers until the test ends. */
  function follow(api: BridgeApi, options: { after: number | null; session?: number }) {
    const controller = new AbortController();
    const events: SpeechFeedEvent[] = [];
    const ended = (async () => {
      for await (const event of api.speechFeed({ ...options, signal: controller.signal })) {
        events.push(event);
      }
    })();
    const stop = () => {
      controller.abort();
      return ended;
    };
    onTestFinished(stop);
    const heard = () => events.flatMap((e) => (e.type === 'entry' ? [e.entry.text] : []));
    return { events, heard, stop };
  }

  describe('status', () => {
    it('tells the newest seq, and the current session', async () => {
      const subject = await setup();
      const api = subject.api();
      expect((await api.status()).buffer).toMatchObject({ size: 0, lastSeq: null });
      await subject.speak('one', 'two');
      const session = await api.startSession({ name: 'checkout' });
      const status = await api.status();
      expect(status.bridge.state).toBe('ready');
      expect(status.buffer).toMatchObject({ size: 2, firstSeq: 1, lastSeq: 2, headSeq: 2 });
      expect(status.session).toMatchObject({ current: { id: session.id }, count: 1 });
    });
  });

  describe('cancelling', () => {
    const reason = new Error('the caller gave up');
    const capture = { quietForMs: 10, firstWithinMs: 10 };

    it.each<[string, (api: BridgeApi, call: { signal: AbortSignal }) => unknown]>([
      ['status', (api, call) => api.status(call)],
      ['currentSessionId', (api, call) => api.currentSessionId(call)],
      ['readSpeech', (api, call) => readAll(api.readSpeech({ since: 0 }, call))],
      ['clear', (api, call) => api.clear(undefined, call)],
      ['mark', (api, call) => api.mark('x', 'info', call)],
      ['latestMarker', (api, call) => api.latestMarker('x', undefined, call)],
      ['startSession', (api, call) => api.startSession({ name: 'x' }, call)],
      ['endSession', (api, call) => api.endSession(undefined, call)],
      ['deleteSession', (api, call) => api.deleteSession(1, call)],
      ['listSessions', (api, call) => api.listSessions(call)],
      ['click', (api, call) => api.click({ x: 1, y: 2 }, call)],
      ['pressKeys', (api, call) => api.pressKeys({ keys: 'a' }, call)],
      ['focusWindow', (api, call) => api.focusWindow({ target: 'playwright' }, call)],
      ['captureClick', (api, call) => api.captureClick({ x: 1, y: 2, capture }, call)],
      ['captureKeys', (api, call) => api.captureKeys({ keys: 'a', capture }, call)],
    ])('%s rejects with the reason of a signal that has aborted', async (_, run) => {
      const subject = await setup();
      const call = { signal: AbortSignal.abort(reason) };
      const api = subject.api();
      await expect(Promise.resolve().then(() => run(api, call))).rejects.toBe(reason);
    });

    it('ends a capture that is waiting for speech', async () => {
      const subject = await setup();
      const controller = new AbortController();
      const capture = subject
        .api()
        .captureKeys(
          { keys: 'h', capture: { firstWithinMs: 60_000, timeoutMs: 60_000 } },
          { signal: controller.signal },
        );
      subject.afterInput(() => controller.abort(reason));
      await expect(capture).rejects.toBe(reason);
    });
  });

  describe('readSpeech', () => {
    it('reads what came after since, oldest first, in batches', async () => {
      const subject = await setup();
      await subject.speak('one', 'two', 'three');
      const batches = [];
      for await (const batch of subject.api().readSpeech({ since: 1, batchSize: 1 })) {
        batches.push({ texts: texts(batch.entries), truncated: batch.truncated });
      }
      expect(batches).toEqual([
        { texts: ['two'], truncated: false },
        { texts: ['three'], truncated: false },
      ]);
    });

    it('reads no further batch once the caller has enough', async () => {
      const subject = await setup();
      await subject.speak('one', 'two', 'three');
      const read: string[] = [];
      for await (const batch of subject.api().readSpeech({ since: 0, batchSize: 1 })) {
        read.push(...texts(batch.entries));
        break;
      }
      expect(read).toEqual(['one']);
    });

    it('describes speech and markers', async () => {
      const subject = await setup();
      await subject.speak('one');
      await subject.api().mark('step', 'info');
      const { entries } = await readAll(subject.api().readSpeech({ since: 0 }));
      expect(entries).toMatchObject([
        { seq: 1, kind: 'speech', source: 'tcp', voice: null, sessionId: null },
        { seq: 2, kind: 'marker', source: 'api', connectionId: null, text: 'step' },
      ]);
    });

    it("lists one session's entries, by id, 'current' or 'active'", async () => {
      const subject = await setup();
      const api = subject.api();
      await subject.speak('outside');
      const one = await api.startSession({ name: 'one' });
      await subject.speak('first');
      await api.startSession({ name: 'two' });
      await subject.speak('second');
      const read = async (session: number | 'current' | 'active') =>
        texts((await readAll(api.readSpeech({ since: 0, session }))).entries);
      expect(await read(one.id)).toEqual(['first']);
      expect(await read('current')).toEqual(['second']);
      expect(await api.currentSessionId()).toBe((await api.status()).session.current?.id);
      expect(await read('active')).toEqual(['second']);
    });

    it("without a current session, 'active' is everything and 'current' is not found", async () => {
      const subject = await setup();
      const api = subject.api();
      await subject.speak('one');
      expect(
        texts((await readAll(api.readSpeech({ since: 0, session: 'active' }))).entries),
      ).toEqual(['one']);
      await expect(readAll(api.readSpeech({ since: 0, session: 'current' }))).rejects.toMatchObject(
        notFound,
      );
      await expect(api.currentSessionId()).rejects.toMatchObject(notFound);
      await expect(readAll(api.readSpeech({ since: 0, session: 99 }))).rejects.toMatchObject(
        notFound,
      );
    });

    it('says truncated when speech after since was dropped from the full buffer', async () => {
      const subject = await setup({ maxEntries: 2 });
      await subject.speak('one', 'two', 'three');
      const api = subject.api();
      const page = await readAll(api.readSpeech({ since: 0 }));
      expect(texts(page.entries)).toEqual(['two', 'three']);
      expect(page.truncated).toBe(true);
      expect((await readAll(api.readSpeech({ since: 1 }))).truncated).toBe(false);
    });

    it("says truncated for a session only when the session's own speech was dropped", async () => {
      const subject = await setup({ maxEntries: 2 });
      const api = subject.api();
      await subject.speak('outside');
      const session = await api.startSession({ name: 'one' });
      await subject.speak('first', 'second');
      const read = () => readAll(api.readSpeech({ since: 0, session: session.id }));
      expect((await read()).truncated).toBe(false);
      const feed = follow(api, { after: 0, session: session.id });
      await vi.waitFor(() => expect(feed.heard()).toEqual(['first', 'second']));
      expect(feed.events.map((e) => e.type)).toEqual(['entry', 'entry']);
      await subject.speak('third');
      expect((await read()).truncated).toBe(true);
    });
  });

  describe('a since above every seq', () => {
    it('reads from the start, and says truncated', async () => {
      const subject = await setup();
      await subject.speak('one', 'two');
      const page = await readAll(subject.api().readSpeech({ since: 1_000_000, batchSize: 1 }));
      expect(texts(page.entries)).toEqual(['one', 'two']);
      expect(page.truncated).toBe(true);
    });
  });

  describe('clear and markers', () => {
    it('clears everything, and seq goes on', async () => {
      const subject = await setup();
      const api = subject.api();
      await subject.speak('one', 'two');
      await api.clear();
      expect((await readAll(api.readSpeech({ since: 0 }))).entries).toEqual([]);
      await subject.speak('three');
      expect((await readAll(api.readSpeech({ since: 0 }))).entries).toMatchObject([{ seq: 3 }]);
    });

    it('clears one scope and keeps the session', async () => {
      const subject = await setup();
      const api = subject.api();
      await subject.speak('outside');
      const session = await api.startSession({ name: 'one' });
      await subject.speak('inside');
      await api.clear('current');
      expect((await api.status()).buffer).toMatchObject({ lastSeq: 1, headSeq: 2 });
      expect(texts((await readAll(api.readSpeech({ since: 0 }))).entries)).toEqual(['outside']);
      expect((await api.listSessions()).currentId).toBe(session.id);
      await subject.speak('again');
      await api.clear('none');
      expect(texts((await readAll(api.readSpeech({ since: 0 }))).entries)).toEqual(['again']);
    });

    it('refuses to clear an ended session, or the current one when none is', async () => {
      const subject = await setup();
      const api = subject.api();
      const one = await api.startSession({ name: 'one' });
      await subject.speak('first');
      await api.endSession();
      await expect(api.clear(one.id)).rejects.toMatchObject(invalid);
      await expect(api.clear('current')).rejects.toMatchObject(notFound);
    });

    it('finds the newest marker with a label, in a scope', async () => {
      const subject = await setup();
      const api = subject.api();
      await api.mark('step', 'info');
      const session = await api.startSession({ name: 'one' });
      const inside = await api.mark('step', 'info');
      await api.endSession();
      const newest = await api.mark('step', 'info');
      expect(await api.latestMarker('step')).toEqual(newest);
      expect(await api.latestMarker('step', session.id)).toEqual(inside);
      expect(await api.latestMarker('step', 'active')).toEqual(newest);
      expect(await api.latestMarker('other')).toBeNull();
      await expect(api.latestMarker('step', 'current')).rejects.toMatchObject(notFound);
    });

    it('trims a label, and refuses a blank or too long one', async () => {
      const subject = await setup();
      const api = subject.api();
      const marker = await api.mark('  step ', 'info');
      expect(marker.text).toBe('step');
      expect(await api.latestMarker(' step  ')).toEqual(marker);
      for (const label of ['  ', 'x'.repeat(1001)]) {
        await expect(api.mark(label, 'info')).rejects.toMatchObject(invalid);
        await expect(api.latestMarker(label)).rejects.toMatchObject(invalid);
      }
    });
  });

  describe('sessions', () => {
    it('counts the error markers of a session', async () => {
      const subject = await setup();
      const api = subject.api();
      const session = await api.startSession({ name: 'failing' });
      await api.mark('step', 'info');
      expect(await api.mark('Test failed', 'error')).toMatchObject({ level: 'error' });
      const { sessions } = await api.listSessions();
      expect(sessions.find((s) => s.id === session.id)).toMatchObject({
        entries: 2,
        errorMarkers: 1,
      });
    });

    it('starts a session after the speech so far, which ends the one before', async () => {
      const subject = await setup();
      const api = subject.api('worker');
      await subject.speak('before');
      const one = await api.startSession({ name: 'one', run: 'nightly' });
      expect(one).toMatchObject({
        name: 'one',
        run: 'nightly',
        client: 'worker',
        startSeq: 1,
        endedAt: null,
        replaced: null,
      });
      await subject.speak('first');
      const two = await api.startSession({ name: 'two' });
      expect(two).toMatchObject({ run: null, startSeq: 2, replaced: null });
      expect(two.id).toBeGreaterThan(one.id);
      const { sessions, currentId } = await api.listSessions();
      expect(currentId).toBe(two.id);
      expect(sessions.map((s) => [s.name, s.endedAt === null])).toEqual([
        ['two', true],
        ['one', false],
      ]);
      expect(sessions[1]).toMatchObject({ firstSeq: 2, lastSeq: 2, entries: 1 });
    });

    it("names another client's session it replaced", async () => {
      const subject = await setup();
      const first = await subject.api('agent').startSession({ name: 'audit' });
      const second = await subject.api('worker').startSession({ name: 'test' });
      expect(second.replaced).toMatchObject({ id: first.id, client: 'agent' });
    });

    it('reads a deleted session as empty, not as unknown', async () => {
      const subject = await setup();
      const api = subject.api();
      const session = await api.startSession({ name: 'one' });
      await subject.speak('first');
      await api.endSession();
      await api.deleteSession(session.id);
      expect(await readAll(api.readSpeech({ since: 0, session: session.id }))).toEqual({
        entries: [],
        truncated: false,
      });
      expect(await api.latestMarker('step', session.id)).toBeNull();
      const feed = follow(api, { after: 0, session: session.id });
      // Nothing says when the feed is connected: clear until it hears of it.
      await vi.waitFor(async () => {
        await api.clear();
        expect(feed.events).toContainEqual({ type: 'clear' });
      });
      expect(feed.heard()).toEqual([]);
    });

    it('lists an ended session only while it has entries', async () => {
      const subject = await setup();
      const api = subject.api();
      await api.startSession({ name: 'silent' });
      await api.endSession();
      expect((await api.listSessions()).sessions).toEqual([]);
    });

    it('describes a session by what is left of it in the buffer', async () => {
      const subject = await setup({ maxEntries: 2 });
      const api = subject.api();
      const session = await api.startSession({ name: 'one' });
      await subject.speak('first', 'second', 'third');
      const left = { id: session.id, firstSeq: 2, lastSeq: 3, entries: 2 };
      expect((await api.listSessions()).sessions).toMatchObject([left]);
      expect((await api.status()).session.current).toMatchObject(left);
      await api.clear('current');
      expect((await api.listSessions()).sessions).toMatchObject([
        { id: session.id, firstSeq: null, lastSeq: null, entries: 0 },
      ]);
    });

    it('ends the current session, also when there is none', async () => {
      const subject = await setup();
      const api = subject.api();
      await api.startSession({ name: 'one' });
      expect(await api.endSession()).toBe(true);
      expect((await api.listSessions()).currentId).toBeNull();
      expect(await api.endSession()).toBe(true);
    });

    it('ends a session by id only while it is current', async () => {
      const subject = await setup();
      const api = subject.api();
      const one = await api.startSession({ name: 'one' });
      const two = await api.startSession({ name: 'two' });
      expect(await api.endSession(one.id)).toBe(false);
      expect(await api.endSession(two.id + 100)).toBe(false);
      expect((await api.listSessions()).currentId).toBe(two.id);
      expect(await api.endSession(two.id)).toBe(true);
      expect((await api.listSessions()).currentId).toBeNull();
    });

    it('deletes an ended session with its speech, not the current or an unknown one', async () => {
      const subject = await setup();
      const api = subject.api();
      const one = await api.startSession({ name: 'one' });
      await subject.speak('first');
      const two = await api.startSession({ name: 'two' });
      await subject.speak('second');
      await expect(api.deleteSession(two.id)).rejects.toMatchObject(invalid);
      await expect(api.deleteSession(two.id + 100)).rejects.toMatchObject(notFound);
      await api.deleteSession(one.id);
      // Again: there is nothing left to delete, which is not an error.
      await api.deleteSession(one.id);
      expect(texts((await readAll(api.readSpeech({ since: 0 }))).entries)).toEqual(['second']);
      expect((await api.listSessions()).sessions.map((s) => s.id)).toEqual([two.id]);
    });
  });

  describe('speechFeed', () => {
    /** A feed that has delivered the entry before it, so it is known to be connected. */
    async function connected(subject: Subject, api: BridgeApi) {
      await subject.speak('before');
      const feed = follow(api, { after: 0 });
      await vi.waitFor(() => expect(feed.heard()).toEqual(['before']));
      return feed;
    }

    it('delivers only what is new without after', async () => {
      const subject = await setup();
      await subject.speak('before');
      const feed = follow(subject.api(), { after: null });
      // Nothing says when the feed is connected: speak until it hears something.
      await vi.waitFor(async () => {
        await subject.speak('live');
        expect(feed.heard()).toContain('live');
      });
      expect(feed.heard()).not.toContain('before');
    });

    it('replays what came after after', async () => {
      const subject = await setup();
      await subject.speak('one', 'two');
      const feed = follow(subject.api(), { after: 1 });
      await vi.waitFor(() => expect(feed.heard()).toEqual(['two']));
      expect(feed.events.map((e) => e.type)).toEqual(['entry']);
    });

    it.each([
      ['dropped from the full buffer', { maxEntries: 2 }, 0, ['two', 'three']],
      ['never handed out', {}, 1000, ['one', 'two', 'three']],
    ])('says truncated first for entries %s', async (_what, options, after, replay) => {
      const subject = await setup(options);
      await subject.speak('one', 'two', 'three');
      const feed = follow(subject.api(), { after });
      await vi.waitFor(() => expect(feed.heard()).toEqual(replay));
      expect(feed.events[0]).toEqual({ type: 'truncated' });
    });

    it('resumes after a drop with no gap', async () => {
      const subject = await setup();
      const feed = await connected(subject, subject.api());
      subject.dropFeeds();
      await subject.speak('meanwhile');
      await vi.waitFor(() => expect(feed.heard()).toEqual(['before', 'meanwhile']));
      expect(feed.events.map((e) => e.type)).toEqual(['entry', 'entry']);
    });

    it('reports sessions and clears', async () => {
      const subject = await setup();
      const api = subject.api();
      const feed = await connected(subject, api);
      await api.startSession({ name: 'one' });
      await api.startSession({ name: 'two' });
      await api.clear();
      await vi.waitFor(() => expect(feed.events.at(-1)).toEqual({ type: 'clear' }));
      expect(
        feed.events.flatMap((e) =>
          e.type === 'session' ? [[e.session.name, e.session.endedAt === null]] : [],
        ),
      ).toEqual([
        ['one', true],
        ['one', false],
        ['two', true],
      ]);
    });

    it("delivers only one session's entries when asked to", async () => {
      const subject = await setup();
      const api = subject.api();
      const one = await api.startSession({ name: 'one' });
      await subject.speak('first');
      const feed = follow(api, { after: 0, session: one.id });
      await vi.waitFor(() => expect(feed.heard()).toEqual(['first']));
      await subject.speak('more');
      await api.startSession({ name: 'two' });
      await subject.speak('second');
      await vi.waitFor(() => expect(feed.heard()).toEqual(['first', 'more']));
    });

    it("keeps another scope's clear from a session's feed", async () => {
      const subject = await setup();
      const api = subject.api();
      const one = await api.startSession({ name: 'one' });
      await subject.speak('first');
      const feed = follow(api, { after: 0, session: one.id });
      await vi.waitFor(() => expect(feed.heard()).toEqual(['first']));
      await api.endSession();
      await api.startSession({ name: 'two' });
      await api.clear('current');
      // A clear of everything reaches the feed, and marks that the one before would have arrived.
      await api.clear();
      await vi.waitFor(() => expect(feed.events.at(-1)).toEqual({ type: 'clear' }));
      expect(feed.events.filter((e) => e.type === 'clear')).toHaveLength(1);
    });

    it('refuses the session of nobody instead of trying again', async () => {
      const subject = await setup();
      const feed = subject.api().speechFeed({
        after: null,
        session: 99,
        signal: new AbortController().signal,
      });
      await expect(feed[Symbol.asyncIterator]().next()).rejects.toMatchObject(notFound);
    });

    it('ends when its signal aborts', async () => {
      const subject = await setup();
      const feed = await connected(subject, subject.api());
      await expect(feed.stop()).resolves.toBeUndefined();
    });
  });

  describe('input', () => {
    it('records the speech an input causes, from the newest seq before it', async () => {
      const subject = await setup();
      await subject.speak('before');
      subject.sayAfterInput('Heading');
      const capture = await subject.api().captureKeys({
        keys: 'h',
        capture: { firstWithinMs: 2000, quietForMs: 200, timeoutMs: 5000 },
      });
      // The start is the input's own marker.
      expect(capture).toMatchObject({ status: 'silent', startSeq: 2, omitted: 0 });
      expect(texts(capture.entries)).toEqual(['Heading']);
    });

    it('marks input before the speech it causes, unless told not to', async () => {
      const subject = await setup();
      subject.sayAfterInput('Heading');
      await subject.api().captureKeys({ keys: ['h', 'Insert+T'], capture: { quietForMs: 50 } });
      await subject.api().click({ x: 1, y: 2 });
      await subject.api().pressKeys({ keys: 'a', mark: false });
      await subject.api().click({ x: 1, y: 2, mark: false });
      const { entries } = await readAll(subject.api().readSpeech({ since: 0 }));
      expect(entries.map((e) => `${e.kind} ${e.text}`)).toEqual([
        'marker keys: h Insert+T',
        'speech Heading',
        'marker click: left 1,2',
      ]);
    });

    it('says no-speech when the input causes none', async () => {
      const subject = await setup();
      const capture = await subject
        .api()
        .captureClick({ x: 1, y: 2, capture: { firstWithinMs: 50, quietForMs: 10 } });
      expect(capture).toMatchObject({
        status: 'no-speech',
        startSeq: expect.any(Number) as number,
        entries: [],
        truncated: false,
      });
    });

    it('says timeout when the speech has not paused by the end', async () => {
      const subject = await setup();
      subject.sayAfterInput('Heading');
      const capture = await subject.api().captureKeys({
        keys: 'h',
        capture: { firstWithinMs: 3000, quietForMs: 10_000, timeoutMs: 3000 },
      });
      expect(capture).toMatchObject({ status: 'timeout', omitted: 0, truncated: false });
      expect(texts(capture.entries)).toEqual(['Heading']);
    });

    it('keeps the speech of a capture that the full buffer dropped meanwhile', async () => {
      const subject = await setup({ maxEntries: 2 });
      // Said between the two keys: the first is gone from the buffer when they are all sent.
      subject.afterInput(() => void subject.speak('one', 'two', 'three'));
      const capture = await subject.api().captureKeys({
        keys: ['h', 'h'],
        delayMs: 1000,
        capture: { quietForMs: 100 },
      });
      expect(capture).toMatchObject({ status: 'silent', truncated: false, omitted: 0 });
      expect(texts(capture.entries)).toEqual(['one', 'two', 'three']);
    });

    it('holds the first entries of a capture, and counts the rest', async () => {
      const subject = await setup({ maxEntries: 20_000 });
      const lines = Array.from({ length: 10_002 }, (_, i) => `line ${i}`);
      subject.afterInput(() => void subject.speak(...lines));
      const capture = await subject
        .api()
        .captureKeys({ keys: 'h', capture: { quietForMs: 500, timeoutMs: 30_000 } });
      expect(capture).toMatchObject({ status: 'silent', omitted: 2, truncated: false });
      expect(capture.entries).toHaveLength(10_000);
      expect(capture.entries.at(-1)?.text).toBe('line 9999');
    });

    it.each<[string, (api: BridgeApi, request: KeyPress) => Promise<unknown>]>([
      ['pressKeys', (api, request) => api.pressKeys(request)],
      [
        'captureKeys',
        (api, request) => api.captureKeys({ ...request, capture: { firstWithinMs: 0 } }),
      ],
    ])('%s stops before the first chord without the expected browser', async (_, press) => {
      const request = {
        keys: ['Tab', 'Tab', 'Enter'],
        delayMs: 0,
        expectedTarget: 'playwright',
      } as const;
      const markers = async (api: BridgeApi) =>
        texts((await readAll(api.readSpeech({ since: 0 }))).entries);
      const wrongWindow = (sentChords: number) => ({
        name: 'BridgeHttpError',
        status: 409,
        code: 'WRONG_WINDOW',
        kind: 'rejected',
        details: { expectedTarget: 'playwright', sentChords, totalChords: 3 },
      });

      const never = (await setup({ browserForChords: 0 })).api();
      await expect(press(never, request)).rejects.toMatchObject(wrongWindow(0));
      expect(await markers(never)).toEqual([]);

      // The chords before it stay sent, and marked.
      const lost = (await setup({ browserForChords: 2 })).api();
      await expect(press(lost, request)).rejects.toMatchObject(wrongWindow(2));
      expect(await markers(lost)).toEqual(['keys: Tab Tab Enter']);

      const kept = (await setup({ browserForChords: 3 })).api();
      await press(kept, request);
      expect(await markers(kept)).toEqual(['keys: Tab Tab Enter']);
    });

    it('finds no window of a browser that is not running', async () => {
      const subject = await setup();
      await expect(subject.api().focusWindow({ target: 'playwright' })).rejects.toMatchObject(
        notFound,
      );
    });
  });
}
