import type { SpeechEvent } from './speech-event.js';
import { API_LIMITS, firstSeqOfRun } from '@screenreader-speech-capture/shared/rules';
import { describe, expect, it } from 'vitest';
import { silentSpeechLog } from '../../test/fakes.js';
import { SpeechLog, type SpeechLine } from './speech-log.js';

const at = (ms: number) => new Date(ms);

const line = (text: string): SpeechLine => ({
  text,
  receivedAt: at(0),
  source: 'tcp',
  voice: null,
  connectionId: 1,
});

function fill(log: SpeechLog, count: number) {
  for (let i = 1; i <= count; i++) log.record(line(`t${i}`));
}

const texts = (log: SpeechLog, since: number, limit = 100, sessionId?: number | null) =>
  log.page(since, limit, sessionId).entries.map((e) => e.text);

const start = (log: SpeechLog, name: string, ms = 0) =>
  log.startSession({ name, run: null, client: null, startedAt: at(ms) }).started;

const names = (log: SpeechLog) => log.sessions().map((s) => s.name);

describe('SpeechLog', () => {
  describe('entries', () => {
    it('assigns increasing seq and pages the entries after since', () => {
      const log = silentSpeechLog(10);
      fill(log, 3);
      expect(log.page(0, 100).entries.map((e) => e.seq)).toEqual([1, 2, 3]);
      expect(texts(log, 1)).toEqual(['t2', 't3']);
      expect(texts(log, 0, 2)).toEqual(['t1', 't2']);
      expect(texts(log, 3)).toEqual([]);
    });

    it('stamps entries with the monotonic time, and keeps that of the last speech', () => {
      let tick = 0;
      const log = new SpeechLog(
        10,
        1,
        () => {},
        () => ++tick,
      );
      expect(log.lastSpeechTick).toBeNull();
      log.record(line('a'));
      log.addMarker('marker', at(0));
      expect(log.page(0).entries.map((e) => e.receivedTick)).toEqual([1, 2]);
      expect(log.lastSpeechTick).toBe(1);
      log.clear();
      expect(log.lastSpeechTick).toBe(1);
    });

    it('keeps when speech was last received, whatever happens to the entry', () => {
      const log = silentSpeechLog(2);
      expect(log.lastSpeechAt).toBeNull();
      log.addMarker('marker', at(0));
      expect(log.lastSpeechAt).toBeNull();

      start(log, 'one');
      log.record({ ...line('a'), receivedAt: at(5) });
      log.addMarker('marker', at(9));
      expect(log.lastSpeechAt).toEqual(at(5));
      log.clear('current');
      expect(log.lastSpeechAt).toEqual(at(5));
      log.clear();
      expect(log.lastSpeechAt).toEqual(at(5));

      log.record({ ...line('b'), receivedAt: at(7) });
      log.addMarker('marker', at(0));
      log.addMarker('marker', at(0));
      expect(log.page(0).entries.map((e) => e.kind)).toEqual(['marker', 'marker']);
      expect(log.lastSpeechAt).toEqual(at(7));
    });

    it('starts seq at the first seq of the run that started at runStartedAt', () => {
      const log = silentSpeechLog(10, 1_000);
      expect(log.record(line('a')).seq).toBe(firstSeqOfRun(1_000));
      expect(log.page(999).entries.map((e) => e.text)).toEqual(['a']);
    });

    it('reports the newest seq handed out, also for a log without entries and after a clear', () => {
      const log = silentSpeechLog(2, 1_000);
      expect(log.headSeq).toBe(999);
      fill(log, 3);
      expect(log.headSeq).toBe(1_002);
      log.clear();
      expect(log.stats().lastSeq).toBeNull();
      expect(log.headSeq).toBe(1_002);
    });

    it('reports hasMore while entries after the page remain', () => {
      const log = silentSpeechLog(10);
      fill(log, 3);
      expect(log.page(0, 2).hasMore).toBe(true);
      expect(log.page(2, 2).hasMore).toBe(false);
      expect(log.page(0, 3).hasMore).toBe(false);
      expect(log.page(3, 2).hasMore).toBe(false);
    });

    it('drops the oldest entries when full and reports truncated', () => {
      const log = silentSpeechLog(3);
      fill(log, 5);
      expect(texts(log, 0)).toEqual(['t3', 't4', 't5']);
      expect(log.page(0, 100).truncated).toBe(true);
      expect(log.page(1, 100).truncated).toBe(true);
      expect(log.page(2, 100).truncated).toBe(false);
      expect(log.stats()).toEqual({ size: 3, maxEntries: 3, firstSeq: 3, lastSeq: 5, headSeq: 5 });
    });

    it('stays correct over many overflows', () => {
      const log = silentSpeechLog(4);
      fill(log, 10_000);
      expect(texts(log, 0)).toEqual(['t9997', 't9998', 't9999', 't10000']);
      expect(texts(log, 9998)).toEqual(['t9999', 't10000']);
    });

    it('keeps counting seq after clear, and clear is not truncation', () => {
      const log = silentSpeechLog(2);
      fill(log, 3);
      log.clear();
      expect(log.stats()).toEqual({
        size: 0,
        maxEntries: 2,
        firstSeq: null,
        lastSeq: null,
        headSeq: 3,
      });
      const next = log.record(line('after'));
      expect(next.seq).toBe(4);
      expect(log.page(0, 100)).toEqual({ entries: [next], truncated: false, hasMore: false });
    });

    // Large enough that work per entry in one of these calls breaks the bound, small enough to
    // fill well within the test timeout on a loaded machine.
    it('stays fast with a large full buffer', () => {
      const log = silentSpeechLog(100_000);
      const s = start(log, 'big');
      fill(log, 110_000);
      const began = performance.now();
      for (let i = 0; i < 1000; i++) {
        log.record(line('more'));
        log.stats();
        log.sessions();
        log.page(log.stats().lastSeq! - 10, 100, s.id);
      }
      expect(performance.now() - began).toBeLessThan(500);
      expect(log.stats().size).toBe(100_000);
    });
  });

  describe('sessions', () => {
    it('gives increasing ids, makes the new session current and ends the previous one', () => {
      const log = silentSpeechLog(10);
      expect(log.currentSession()).toBeNull();
      const a = start(log, 'a', 1);
      expect(a).toEqual({
        id: 1,
        name: 'a',
        run: null,
        client: null,
        startedAt: at(1),
        endedAt: null,
        startSeq: 0,
        firstSeq: null,
        lastSeq: null,
        entries: 0,
        errorMarkers: 0,
      });
      log.record(line('a1'));
      const { ended, started } = log.startSession({
        name: 'b',
        run: 'r',
        client: null,
        startedAt: at(2),
      });
      expect(ended).toMatchObject({ id: 1, endedAt: at(2), firstSeq: 1, lastSeq: 1, entries: 1 });
      expect(started).toMatchObject({ id: 2, run: 'r', endedAt: null, startSeq: 1 });
      expect(log.page(started.startSeq, 100, started.id).entries).toEqual([]);
      expect(log.currentSession()?.id).toBe(2);
      expect(log.sessions().map((s) => s.id)).toEqual([2, 1]);
    });

    it('ends the current session once', () => {
      const log = silentSpeechLog(10);
      start(log, 'a', 1);
      expect(log.endSession(at(2))).toMatchObject({ id: 1, endedAt: at(2), entries: 0 });
      expect(log.currentSession()).toBeNull();
      expect(log.endSession(at(3))).toBeNull();
    });

    it('records entries in the current session and pages one session', () => {
      const log = silentSpeechLog(10);
      log.record(line('before'));
      const a = start(log, 'a');
      log.record(line('a1'));
      log.record(line('a2'));
      log.endSession(at(1));
      log.record(line('between'));
      const b = start(log, 'b');
      log.record(line('b1'));
      expect(log.sessions()).toMatchObject([
        { id: b.id, firstSeq: 5, lastSeq: 5, entries: 1 },
        { id: a.id, firstSeq: 2, lastSeq: 3, entries: 2 },
      ]);
      expect(texts(log, 0, 100, a.id)).toEqual(['a1', 'a2']);
      expect(texts(log, 2, 100, a.id)).toEqual(['a2']);
      expect(log.page(0, 1, a.id).hasMore).toBe(true);
      expect(texts(log, 0, 100, null)).toEqual(['before', 'between']);
    });

    it('reports truncated only for the session that lost entries', () => {
      const log = silentSpeechLog(3);
      const a = start(log, 'a');
      log.record(line('a1'));
      log.record(line('a2'));
      const b = start(log, 'b').id;
      log.record(line('b1'));
      log.record(line('b2'));
      expect(log.sessions().find((s) => s.id === a.id)).toMatchObject({
        firstSeq: 2,
        lastSeq: 2,
        entries: 1,
      });
      expect(log.page(0, 100, a.id)).toMatchObject({ truncated: true });
      expect(log.page(1, 100, a.id)).toMatchObject({ truncated: false });
      expect(log.page(0, 100, b)).toMatchObject({ truncated: false });

      log.record(line('b3'));
      expect(log.page(0, 100, a.id)).toEqual({ entries: [], truncated: true, hasMore: false });
    });

    it('counts the entries outside sessions that are still in the buffer', () => {
      const log = silentSpeechLog(3);
      expect(log.outsideEntries()).toBe(0);
      log.record(line('o1'));
      start(log, 'a');
      log.record(line('a1'));
      log.endSession(at(1));
      log.record(line('o2'));
      expect(log.outsideEntries()).toBe(2);
      log.record(line('o3')); // over the cap: o1 is dropped
      expect(log.outsideEntries()).toBe(2);
      log.clear();
      expect(log.outsideEntries()).toBe(0);
    });

    it('counts the error markers of a session that are still in the buffer', () => {
      const log = silentSpeechLog(4);
      const errors = () => log.sessions().map((s) => [s.name, s.errorMarkers]);
      start(log, 'a');
      log.addMarker('step', at(0));
      log.addMarker('Test failed: one', at(0), 'error');
      expect(errors()).toEqual([['a', 1]]);
      log.addMarker('Test failed: two', at(0), 'error');
      expect(errors()).toEqual([['a', 2]]);
      expect(log.endSession(at(1))).toMatchObject({ errorMarkers: 2 });

      start(log, 'b');
      log.record(line('b1'));
      log.record(line('b2'));
      log.record(line('b3')); // over the cap: the info marker is dropped, then an error marker
      expect(errors()).toEqual([
        ['b', 0],
        ['a', 1],
      ]);
      log.addMarker('Test failed: b', at(1), 'error'); // drops a's last entry: a is forgotten
      expect(errors()).toEqual([['b', 1]]);
      log.clear('current');
      expect(errors()).toEqual([['b', 0]]);
      log.addMarker('Test failed: b', at(1), 'error');
      log.endSession(at(2));
      start(log, 'c');
      log.addMarker('Test failed: c', at(2), 'error');
      log.clear();
      expect(errors()).toEqual([['c', 0]]);
    });

    it('pages the entries outside sessions, truncated only when one of them was dropped', () => {
      const log = silentSpeechLog(3);
      start(log, 'a');
      log.record(line('a1'));
      log.endSession(at(1));
      log.record(line('o1'));
      start(log, 'b');
      log.record(line('b1'));
      log.endSession(at(2));
      log.record(line('o2'));
      // a1 was dropped: not an outside entry.
      expect(log.page(0, 100, null)).toEqual({
        entries: [expect.objectContaining({ text: 'o1' }), expect.objectContaining({ text: 'o2' })],
        truncated: false,
        hasMore: false,
      });

      start(log, 'c');
      log.record(line('c1'));
      expect(log.page(0, 100, null)).toMatchObject({ truncated: true });
      expect(log.page(2, 100, null)).toMatchObject({ truncated: false });

      log.clear();
      expect(log.page(0, 100, null)).toEqual({ entries: [], truncated: false, hasMore: false });
    });

    it('forgets an ended session once its last entry is dropped, keeps the current one', () => {
      const log = silentSpeechLog(2);
      start(log, 'a');
      log.record(line('a1'));
      start(log, 'b');
      log.record(line('b1'));
      expect(names(log)).toEqual(['b', 'a']);
      log.record(line('b2')); // pushes a1 out
      expect(names(log)).toEqual(['b']);
      log.record(line('b3'));
      log.record(line('b4'));
      expect(names(log)).toEqual(['b']);
    });

    it('still reports truncated for every session forgotten because its entries were dropped', () => {
      const log = silentSpeechLog(1);
      const a = start(log, 'a').id;
      log.record(line('a1')); // seq 1
      const b = start(log, 'b').id;
      log.record(line('b1')); // seq 2, pushes a1 out
      const c = start(log, 'c').id;
      log.record(line('c1')); // seq 3, pushes b1 out
      expect(names(log)).toEqual(['c']);
      expect(log.page(0, 100, a)).toEqual({ entries: [], truncated: true, hasMore: false });
      expect(log.page(0, 100, b)).toEqual({ entries: [], truncated: true, hasMore: false });
      expect(log.page(2, 100, b).truncated).toBe(false);
      expect(log.page(0, 100, c).truncated).toBe(false);

      log.clear();
      expect(log.page(0, 100, a).truncated).toBe(false);
      expect(log.page(0, 100, b).truncated).toBe(false);
    });

    it('does not report truncated for newer sessions after one was forgotten', () => {
      const log = silentSpeechLog(2);
      start(log, 'old');
      log.record(line('old1')); // seq 1
      const empty = start(log, 'empty').id;
      const current = start(log, 'current').id;
      log.record(line('c1')); // seq 2
      log.record(line('c2')); // seq 3, pushes old1 out
      expect(log.page(0, 100, empty).truncated).toBe(false);
      expect(log.page(0, 100, current).truncated).toBe(false);

      log.record(line('c3')); // seq 4, pushes c1 out: its own drops count
      expect(log.page(1, 100, current).truncated).toBe(true);
      expect(log.page(2, 100, current).truncated).toBe(false);

      log.clear('current');
      expect(log.page(0, 100, current).truncated).toBe(false);
    });

    // Accepted: being exact here would need a record per session ever started.
    it('can report truncated for an old session that lost nothing', () => {
      const log = silentSpeechLog(1);
      const empty = start(log, 'empty').id;
      const deleted = start(log, 'deleted').id;
      log.record(line('d1')); // seq 1
      log.endSession(at(1));
      log.deleteSession(deleted);
      const last = start(log, 'last').id;
      log.record(line('l1')); // seq 2
      expect(log.page(0, 100, empty).truncated).toBe(false);
      expect(log.page(0, 100, deleted).truncated).toBe(false);

      log.endSession(at(2));
      log.record(line('outside')); // pushes l1 out: last is forgotten
      for (const id of [empty, deleted, last]) {
        expect(log.page(0, 100, id).truncated).toBe(true);
        expect(log.page(2, 100, id).truncated).toBe(false);
      }
    });

    it('forgets a session ended without entries, but its id stays taken', () => {
      const log = silentSpeechLog(10);
      start(log, 'empty');
      expect(log.endSession(at(1))).toMatchObject({ name: 'empty', entries: 0 });
      expect(log.sessions()).toEqual([]);
      expect(start(log, 'next').id).toBe(2);
      expect(log.resolveFilter(1)).toBe(1);
      expect(log.page(0, 100, 1)).toEqual({ entries: [], truncated: false, hasMore: false });
    });

    it('clear forgets the ended sessions and keeps the current one', () => {
      const log = silentSpeechLog(10);
      start(log, 'a');
      log.record(line('a1'));
      start(log, 'b');
      log.record(line('b1'));
      log.clear();
      expect(log.sessions()).toMatchObject([{ name: 'b', entries: 0, firstSeq: null }]);
      expect(log.page(0, 100, 1).truncated).toBe(false);
    });
  });

  describe('clear of one scope', () => {
    it('empties the current session and keeps it current', () => {
      const log = silentSpeechLog(10);
      log.record(line('out'));
      start(log, 'a');
      log.record(line('a1'));
      log.record(line('a2'));
      expect(log.clear('current')).toBe(1);
      expect(texts(log, 0)).toEqual(['out']);
      expect(log.currentSession()).toMatchObject({ id: 1 });
      expect(log.sessions()).toMatchObject([{ id: 1, entries: 0, firstSeq: null, lastSeq: null }]);
      log.record(line('a3'));
      expect(texts(log, 0, 100, 1)).toEqual(['a3']);
      expect(log.headSeq).toBe(4);
    });

    it('empties the entries outside sessions, also while a session is current', () => {
      const log = silentSpeechLog(10);
      log.record(line('out'));
      start(log, 'a');
      log.record(line('a1'));
      expect(log.clear('none')).toBeNull();
      expect(texts(log, 0)).toEqual(['a1']);
      expect(log.outsideEntries()).toBe(0);
    });

    it('refuses an ended session, and has no current or unknown session to clear', () => {
      const log = silentSpeechLog(10);
      expect(() => log.clear('current')).toThrow(expect.objectContaining({ kind: 'not-found' }));
      start(log, 'a');
      log.record(line('a1'));
      start(log, 'b');
      expect(() => log.clear(1)).toThrow(expect.objectContaining({ kind: 'invalid' }));
      expect(() => log.clear(9)).toThrow(expect.objectContaining({ kind: 'not-found' }));
      expect(texts(log, 0)).toEqual(['a1']);
    });

    it('clears the current session for active, and everything when none is current', () => {
      const log = silentSpeechLog(10);
      log.record(line('out'));
      start(log, 'a');
      log.record(line('a1'));
      expect(log.clear('active')).toBe(1);
      expect(texts(log, 0)).toEqual(['out']);
      log.record(line('a2'));
      log.endSession(at(1));
      expect(log.clear('active')).toBeUndefined();
      expect(log.stats().size).toBe(0);
      expect(log.sessions()).toEqual([]);
    });
  });

  describe('deleteSession', () => {
    it('removes an ended session and its entries from every read', () => {
      const log = silentSpeechLog(10);
      log.record(line('out'));
      start(log, 'a');
      log.record(line('a1'));
      start(log, 'b');
      log.record(line('b1'));
      log.deleteSession(1);
      expect(texts(log, 0)).toEqual(['out', 'b1']);
      expect(texts(log, 0, 100, 1)).toEqual([]);
      expect(log.stats().size).toBe(2);
      expect(names(log)).toEqual(['b']);
      expect(log.outsideEntries()).toBe(1);
    });

    it('refuses the current session, is a no-op for a forgotten one, 404 for an unknown id', () => {
      const log = silentSpeechLog(10);
      start(log, 'a');
      expect(() => log.deleteSession(1)).toThrow(expect.objectContaining({ kind: 'invalid' }));
      log.endSession(at(1));
      expect(() => log.deleteSession(1)).not.toThrow();
      expect(() => log.deleteSession(2)).toThrow(expect.objectContaining({ kind: 'not-found' }));
      expect(() => log.deleteSession(0)).toThrow(expect.objectContaining({ kind: 'invalid' }));
    });
  });

  describe('resolveFilter', () => {
    it('is undefined without a filter', () => {
      expect(silentSpeechLog(1).resolveFilter(undefined)).toBeUndefined();
    });

    it('resolves current to the current id, NOT_FOUND when none is current', () => {
      const log = silentSpeechLog(1);
      expect(() => log.resolveFilter('current')).toThrow(
        expect.objectContaining({ kind: 'not-found', details: { session: 'current' } }) as Error,
      );
      start(log, 'a');
      expect(log.resolveFilter('current')).toBe(1);
    });

    it('resolves active to the current id, or to no filter when none is current', () => {
      const log = silentSpeechLog(1);
      expect(log.resolveFilter('active')).toBeUndefined();
      start(log, 'a');
      expect(log.resolveFilter('active')).toBe(1);
      log.endSession(at(1));
      expect(log.resolveFilter('active')).toBeUndefined();
    });

    it('resolves none to null', () => {
      const log = silentSpeechLog(1);
      expect(log.resolveFilter('none')).toBeNull();
      start(log, 'a');
      expect(log.resolveFilter('none')).toBeNull();
    });

    it('accepts any id given out so far, NOT_FOUND for later ones', () => {
      const log = silentSpeechLog(1);
      start(log, 'a');
      start(log, 'b');
      log.endSession(at(1));
      expect(log.resolveFilter(1)).toBe(1);
      expect(log.resolveFilter(2)).toBe(2);
      expect(() => log.resolveFilter(3)).toThrow(
        expect.objectContaining({ kind: 'not-found', details: { session: 3 } }) as Error,
      );
    });

    it.each([0, -1, 1.5])('is INVALID_REQUEST for %d', (id) => {
      expect(() => silentSpeechLog(1).resolveFilter(id)).toThrow(
        expect.objectContaining({
          kind: 'invalid',
          details: { field: 'session' },
        }) as Error,
      );
    });
  });

  describe('labels', () => {
    it('stores a marker as coming from the API, without voice or connection', () => {
      expect(silentSpeechLog(10).addMarker('step', at(3))).toEqual({
        seq: 1,
        kind: 'marker',
        text: 'step',
        receivedAt: at(3),
        receivedTick: 0,
        source: 'api',
        voice: null,
        connectionId: null,
        sessionId: null,
        level: 'info',
      });
    });

    it('stores the level of an error marker', () => {
      expect(silentSpeechLog(10).addMarker('Test failed', at(3), 'error').level).toBe('error');
    });

    it('trims a marker and finds it by a trimmed label', () => {
      const log = silentSpeechLog(10);
      expect(log.addMarker('  step 1 ', at(0)).text).toBe('step 1');
      expect(log.latestMarker(' step 1')?.text).toBe('step 1');
    });

    it.each([
      ['', 'label: must not be empty'],
      [
        'x'.repeat(API_LIMITS.markerLength + 1),
        `label: must be at most ${API_LIMITS.markerLength}`,
      ],
    ])('refuses the marker %j', (text, message) => {
      const log = silentSpeechLog(10);
      expect(() => log.addMarker(text, at(0))).toThrow(message);
      expect(() => log.latestMarker(text)).toThrow(message);
      expect(log.stats().size).toBe(0);
    });

    it('leaves the text of speech as it came', () => {
      expect(silentSpeechLog(10).record(line('  ')).text).toBe('  ');
    });

    it('trims the labels of a session, and refuses a bad one before ending the current', () => {
      const log = silentSpeechLog(10);
      const first = log.startSession({
        name: ' checkout ',
        run: ' run 1',
        client: 'ci ',
        startedAt: at(0),
      }).started;
      expect(first).toMatchObject({ name: 'checkout', run: 'run 1', client: 'ci' });
      expect(() =>
        log.startSession({ name: 'next', run: ' ', client: null, startedAt: at(1) }),
      ).toThrow('run: must not be empty');
      expect(log.currentSession()?.id).toBe(first.id);
    });

    it('starts without replacing only while no session is current', () => {
      const log = silentSpeechLog(10);
      const next = { name: 'next', run: null, client: null, startedAt: at(1) };
      const first = log.startSession(next, { replace: false }).started;
      expect(() => log.startSession(next, { replace: false })).toThrow(
        expect.objectContaining({ kind: 'session-running', details: { session: first.id } }),
      );
      expect(log.currentSession()).toMatchObject({ id: first.id, endedAt: null });
      log.endSession(at(2));
      // The refused start used up no id.
      expect(log.startSession(next, { replace: false }).started.id).toBe(first.id + 1);
    });
  });

  describe('latestMarker', () => {
    it('finds the newest marker with the label, never speech', () => {
      const log = silentSpeechLog(10);
      log.addMarker('step', at(0));
      log.record(line('step'));
      log.addMarker('step', at(0));
      log.addMarker('other', at(0));
      expect(log.latestMarker('step')?.seq).toBe(3);
      expect(log.latestMarker('missing')).toBeNull();
    });

    it('looks only in the given session, and not at dropped entries', () => {
      const log = silentSpeechLog(2);
      log.addMarker('step', at(0));
      start(log, 'a');
      log.addMarker('step', at(0));
      expect(log.latestMarker('step', null)?.seq).toBe(1);
      expect(log.latestMarker('step', 1)?.seq).toBe(2);
      log.record(line('x'));
      // The buffer holds two entries: the marker outside sessions was dropped.
      expect(log.latestMarker('step', null)).toBeNull();
      expect(log.latestMarker('step')?.seq).toBe(2);
    });
  });
});

describe('SpeechLog of a run that started at 1000', () => {
  const notFound = expect.objectContaining({ kind: 'not-found' }) as Error;

  it('gives out session ids from the start of the run, like seq', () => {
    const log = silentSpeechLog(10, 1_000);
    expect(start(log, 'a').id).toBe(1_000);
    expect(start(log, 'b').id).toBe(1_001);
    expect(log.record(line('x')).seq).toBe(1_000);
  });

  it.each([1, 999, 1_000, 1_001])('knows no session %i before the first one', (id) => {
    const log = silentSpeechLog(10, 1_000);
    expect(() => log.resolveFilter(id)).toThrow(notFound);
    expect(() => log.endSession(at(1), id)).toThrow(notFound);
    expect(() => log.deleteSession(id)).toThrow(notFound);
    expect(() => log.clear(id)).toThrow(notFound);
  });

  it.each([1, 999, 1_001])("knows nothing of another run's session %i", (id) => {
    const log = silentSpeechLog(10, 1_000);
    start(log, 'a');
    expect(() => log.resolveFilter(id)).toThrow(notFound);
    expect(() => log.endSession(at(1), id)).toThrow(notFound);
    expect(() => log.deleteSession(id)).toThrow(notFound);
    expect(log.currentSession()?.id).toBe(1_000);
  });

  it.each([
    [0, false],
    // Just before the run's first entry: where a reader of this run starts.
    [999, false],
    [1_000, false],
    [1_001, false],
    // From an earlier run, or from one that was ahead of this one's clock.
    [1, true],
    [998, true],
    [1_002, true],
  ])('reads after %i with truncated %s, in every scope', (since, truncated) => {
    const log = silentSpeechLog(10, 1_000);
    log.record(line('outside'));
    const { id } = start(log, 'a');
    log.record(line('inside'));
    expect(log.page(since).truncated).toBe(truncated);
    expect(log.page(since, 10, id).truncated).toBe(truncated);
    expect(log.page(since, 10, null).truncated).toBe(truncated);
  });

  it('reads the run from its start for a since above every seq', () => {
    const log = silentSpeechLog(10, 1_000);
    log.record(line('outside'));
    const { id } = start(log, 'a');
    log.record(line('inside'));
    expect(texts(log, 5_000)).toEqual(['outside', 'inside']);
    expect(texts(log, 5_000, 1)).toEqual(['outside']);
    expect(log.page(5_000, 1).hasMore).toBe(true);
    expect(texts(log, 5_000, 10, id)).toEqual(['inside']);
    expect(texts(log, 5_000, 10, null)).toEqual(['outside']);
  });

  it('still says so on an empty log, and after a clear', () => {
    const log = silentSpeechLog(10, 1_000);
    expect(log.page(1).truncated).toBe(true);
    expect(log.page(999).truncated).toBe(false);
    log.record(line('a'));
    log.clear();
    expect(log.page(1).truncated).toBe(true);
    expect(log.page(999).truncated).toBe(false);
    log.clear('none');
    expect(log.page(1, 10, null).truncated).toBe(true);
  });
});

describe('SpeechLog events', () => {
  function setup() {
    const events: SpeechEvent[] = [];
    /** The current session's id when each event came: the log is in its new state by then. */
    const current: (number | null)[] = [];
    const log: SpeechLog = new SpeechLog(
      10,
      1,
      (event) => {
        events.push(event);
        current.push(log.currentSession()?.id ?? null);
      },
      () => 0,
    );
    const start = (name: string) =>
      log.startSession({ name, run: null, client: null, startedAt: new Date(0) });
    return { log, events, current, start };
  }

  const entry = {
    text: 'one',
    receivedAt: new Date(0),
    source: 'tcp',
    voice: null,
    connectionId: 1,
  } as const;

  it('reports a stored entry', () => {
    const { log, events } = setup();
    const stored = log.record(entry);
    expect(events).toEqual([{ type: 'entry', entry: stored }]);
  });

  it('reports a clear, and which scope was cleared', () => {
    const { log, events, start } = setup();
    start('a');
    events.length = 0;
    log.clear('current');
    log.clear('none');
    log.clear();
    expect(events).toEqual([
      { type: 'clear', sessionId: 1 },
      { type: 'clear', sessionId: null },
      { type: 'clear' },
    ]);
  });

  it('reports the ended session and the new one, once both changes are made', () => {
    const { events, current, start } = setup();
    start('a');
    const { ended, started } = start('b');
    expect(events.slice(1)).toEqual([
      { type: 'session', session: ended },
      { type: 'session', session: started },
    ]);
    expect(current.slice(1)).toEqual([2, 2]);
  });

  it('reports the end of a session, and nothing when none ended or one is deleted', () => {
    const { log, events, start } = setup();
    start('a');
    log.record(entry);
    events.length = 0;
    const ended = log.endSession(new Date(1));
    log.endSession(new Date(2));
    log.deleteSession(1);
    expect(events).toEqual([{ type: 'session', session: ended }]);
  });
});
