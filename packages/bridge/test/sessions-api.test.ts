import {
  checkDto,
  EndSessionResponseSchema,
  CLIENT_HEADER,
} from '@screenreader-speech-capture/shared';
import type {
  ErrorBodyDto,
  SessionDto,
  SessionListDto,
  SpeechListDto,
  StartSessionResponseDto,
  StatusDto,
  WaitResultDto,
} from '@screenreader-speech-capture/shared';
import { describe, expect, it } from 'vitest';
import type { Bridge } from '../src/main.js';
import { eventually, send, start, api, captureLog, json, post } from './helpers.js';

/** The headers of a request by the client named `name`. */
const from = (name: string) => ({ [CLIENT_HEADER]: name });

const startSession = async (bridge: Bridge, body: unknown) =>
  json<SessionDto>(await post(bridge, '/sessions', body));

/** Sends speech lines and waits until the bridge has recorded them. */
async function say(bridge: Bridge, ...lines: string[]) {
  const before = bridge.speech.list({ limit: 10_000 }).entries.length;
  await send(bridge.tcpPort, lines.map((line) => `${line}\r\n`).join(''));
  await eventually(
    () => bridge.speech.list({ limit: 10_000 }).entries.length,
    (count) => count === before + lines.length,
  );
}

const texts = async (bridge: Bridge, query: string) =>
  (await json<SpeechListDto>(await fetch(api(bridge, `/speech?${query}`)))).entries.map(
    (e) => e.text,
  );

describe('Sessions API', () => {
  it('names the client from the header and reports a session of another client it replaces', async () => {
    const { lines, sinks } = captureLog();
    const bridge = await start({}, { sinks });

    const first = await json<StartSessionResponseDto>(
      await post(bridge, '/sessions', { name: 'a' }, from('worker 1')),
    );
    expect(first).toMatchObject({ client: 'worker 1', replaced: null });
    const second = await json<StartSessionResponseDto>(
      await post(bridge, '/sessions', { name: 'b' }, from('worker 2')),
    );
    expect(second.replaced).toMatchObject({ id: first.id, client: 'worker 1' });
    expect((await post(bridge, '/sessions/end', undefined, from('worker 1'))).status).toBe(204);

    const warnings = lines.filter((line) => line.startsWith('[bridge]') && line.includes('WARN'));
    expect(warnings).toEqual([
      expect.stringContaining('session 2 "b" (client worker 2) replaced session 1 "a"'),
      expect.stringContaining('client worker 1 ended session 2 "b" (client worker 2)'),
    ]);
  });

  it('ends a given session only while it is the current one', async () => {
    const bridge = await start();
    await post(bridge, '/sessions', { name: 'a' }, from('worker 1'));
    await post(bridge, '/sessions', { name: 'b' }, from('worker 2'));
    const end = async (id: number) => {
      const response = await post(bridge, `/sessions/end?session=${id}`);
      return { status: response.status, body: await response.json() };
    };
    const current = async () =>
      (await json<SessionListDto>(await fetch(api(bridge, '/sessions')))).currentId;

    expect(await end(1)).toEqual({ status: 200, body: { ended: null } });
    expect(await current()).toBe(2);
    expect(await end(3)).toMatchObject({ status: 404, body: { error: { code: 'NOT_FOUND' } } });
    const ended = await end(2);
    expect(ended).toMatchObject({ status: 200, body: { ended: { id: 2, name: 'b' } } });
    expect(checkDto(EndSessionResponseSchema, ended.body)).toMatchObject({ ok: true });
    expect(await current()).toBeNull();
    expect(await end(2)).toEqual({ status: 200, body: { ended: null } });
  });

  it('starts, lists and ends sessions, and scopes reads to them', async () => {
    const bridge = await start();
    await say(bridge, 'before');

    const response = await post(bridge, '/sessions', { name: 'checkout', run: 'nightly-42' });
    expect(response.status).toBe(201);
    const first = await json<StartSessionResponseDto>(response);
    expect(first).toEqual({
      id: 1,
      name: 'checkout',
      run: 'nightly-42',
      client: null,
      startedAt: expect.any(String) as string,
      endedAt: null,
      startSeq: expect.any(Number) as number,
      firstSeq: null,
      lastSeq: null,
      entries: 0,
      errorMarkers: 0,
      replaced: null,
    });
    await say(bridge, 'a1', 'a2');

    await startSession(bridge, { name: 'second' });
    await say(bridge, 'b1');

    expect(await texts(bridge, 'session=current')).toEqual(['b1']);
    expect(await texts(bridge, 'session=active')).toEqual(['b1']);
    expect(await texts(bridge, 'session=1')).toEqual(['a1', 'a2']);
    expect(await texts(bridge, '')).toEqual(['before', 'a1', 'a2', 'b1']);

    const list = await json<SessionListDto>(await fetch(api(bridge, '/sessions')));
    expect(list.currentId).toBe(2);
    expect(list.sessions.map((s) => [s.id, s.entries, s.firstSeq, s.lastSeq])).toEqual([
      [2, 1, 4, 4],
      [1, 2, 2, 3],
    ]);
    expect(list.sessions[1]!.endedAt).not.toBeNull();

    const ended = await post(bridge, '/sessions/end');
    expect(ended.status).toBe(204);
    await say(bridge, 'after');
    const all = await json<SpeechListDto>(await fetch(api(bridge, '/speech')));
    expect(all.entries.map((e) => e.sessionId)).toEqual([null, 1, 1, 2, null]);
    expect((await post(bridge, '/sessions/end')).status).toBe(204);

    const status = await json<StatusDto>(await fetch(api(bridge, '/status')));
    expect(status.session).toEqual({ current: null, count: 2 });
    // Without a current session, `active` is everything, where `current` is a 404.
    expect(await texts(bridge, 'session=active')).toEqual(['before', 'a1', 'a2', 'b1', 'after']);
  });

  it('counts the error markers of each session', async () => {
    const bridge = await start();
    await startSession(bridge, { name: 'passed' });
    await post(bridge, '/markers', { label: 'step 1' });
    await startSession(bridge, { name: 'failed' });
    await post(bridge, '/markers', { label: 'Test failed: boom', level: 'error' });

    const list = await json<SessionListDto>(await fetch(api(bridge, '/sessions')));
    expect(list.sessions.map((s) => [s.name, s.entries, s.errorMarkers])).toEqual([
      ['failed', 1, 1],
      ['passed', 1, 0],
    ]);
  });

  it('answers 404 for current without a session or an unknown id, on every read', async () => {
    const bridge = await start();
    for (const path of [
      '/speech?session=current',
      '/speech?session=3',
      '/speech/wait?contains=x&session=current',
      '/speech/stream?session=current',
    ]) {
      const response = await fetch(api(bridge, path));
      expect(response.status, path).toBe(404);
      expect((await json<ErrorBodyDto>(response)).error.code).toBe('NOT_FOUND');
    }
  });

  it('validates the start request', async () => {
    const bridge = await start();
    for (const [body, field] of [
      [{}, 'name'],
      [{ name: '  ' }, 'name'],
      [{ name: 'a', run: 5 }, 'run'],
    ] as const) {
      const response = await post(bridge, '/sessions', body);
      expect(response.status).toBe(400);
      expect((await json<ErrorBodyDto>(response)).error.details).toEqual({ field });
    }
    const noJson = await fetch(api(bridge, '/sessions'), { method: 'POST', body: '{}' });
    expect(noJson.status).toBe(415);
  });

  it('leaves the current session alone with replace: false, whoever started it', async () => {
    const bridge = await start();
    const first = await startSession(bridge, { name: 'a', replace: false });
    const refused = await post(bridge, '/sessions', { name: 'b', replace: false });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({
      error: { code: 'SESSION_RUNNING', details: { session: first.id } },
    });
    const list = await json<SessionListDto>(await fetch(api(bridge, '/sessions')));
    expect(list.currentId).toBe(first.id);
    const second = await startSession(bridge, { name: 'b', replace: true });
    expect(second.id).toBe(first.id + 1);
  });

  it('waits for speech of the current session only', async () => {
    const bridge = await start();
    await startSession(bridge, { name: 'a' });
    await say(bridge, 'Submit, button');
    await startSession(bridge, { name: 'b' });
    const result = await json<WaitResultDto>(
      await fetch(api(bridge, '/speech/wait?contains=Submit&session=current&timeoutMs=50')),
    );
    expect(result).toEqual({ matched: false, entries: [], omitted: 0 });
  });

  it('reads, waits for and streams only the speech outside sessions with session=none', async () => {
    const bridge = await start();
    const controller = new AbortController();
    const stream = await fetch(api(bridge, '/speech/stream?session=none'), {
      signal: controller.signal,
    });
    let streamed = '';
    const reader = stream.body!.pipeThrough(new TextDecoderStream()).getReader();
    void (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) return;
          streamed += value;
        }
      } catch {
        // aborted
      }
    })();

    await say(bridge, 'before');
    await startSession(bridge, { name: 'a' });
    await say(bridge, 'inside');
    await post(bridge, '/sessions/end');
    await say(bridge, 'after');

    expect(await texts(bridge, 'session=none')).toEqual(['before', 'after']);
    const wait = await json<WaitResultDto>(
      await fetch(api(bridge, '/speech/wait?contains=inside&session=none&timeoutMs=50')),
    );
    // Times out, having seen only the entries outside sessions.
    expect(wait.matched).toBe(false);
    expect(!wait.matched && wait.entries.map((e) => e.text)).toEqual(['before', 'after']);

    await eventually(
      () => streamed,
      (t) => t.includes('"text":"after"'),
    );
    controller.abort();
    expect(streamed).toContain('"text":"before"');
    expect(streamed).not.toContain('"text":"inside"');
  });

  it('streams session events, and only the entries of the selected session', async () => {
    const bridge = await start();
    await startSession(bridge, { name: 'a' });
    await say(bridge, 'a1');

    const controller = new AbortController();
    const response = await fetch(api(bridge, '/speech/stream?session=1'), {
      headers: { 'last-event-id': '0' },
      signal: controller.signal,
    });
    let text = '';
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    void (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) return;
          text += value;
        }
      } catch {
        // aborted
      }
    })();

    await startSession(bridge, { name: 'b' });
    await say(bridge, 'b1');
    await post(bridge, '/markers', { label: 'in b' });
    await eventually(
      () => text,
      (t) => (t.match(/event: session/g) ?? []).length === 2,
    );
    controller.abort();

    const frames = text
      .split('\n\n')
      .filter((frame) => frame.startsWith('id:') || frame.startsWith('event:'));
    expect(frames.map((frame) => frame.split('\n').find((l) => l.startsWith('event:')))).toEqual([
      'event: entry',
      'event: session',
      'event: session',
    ]);
    expect(frames[0]).toContain('"text":"a1"');
    expect(frames[1]).not.toContain('id:');
    const ended = JSON.parse(frames[1]!.split('data: ')[1]!) as SessionDto;
    expect(ended).toMatchObject({ id: 1, entries: 1, endedAt: expect.any(String) as string });
  });

  it('DELETE /speech wipes the ended sessions and keeps the current one', async () => {
    const bridge = await start();
    await startSession(bridge, { name: 'a' });
    await say(bridge, 'a1');
    await startSession(bridge, { name: 'b' });
    await say(bridge, 'b1');
    await fetch(api(bridge, '/speech'), { method: 'DELETE' });
    const list = await json<SessionListDto>(await fetch(api(bridge, '/sessions')));
    expect(list).toMatchObject({ currentId: 2, sessions: [{ id: 2, entries: 0 }] });
    expect(await texts(bridge, 'session=1')).toEqual([]);
  });

  describe('DELETE /sessions', () => {
    const del = (bridge: Bridge, query: string) =>
      fetch(api(bridge, `/sessions${query}`), { method: 'DELETE' });

    it('deletes an ended session and its entries, keeping the rest', async () => {
      const bridge = await start();
      await say(bridge, 'outside');
      await startSession(bridge, { name: 'a' });
      await say(bridge, 'a1');
      await startSession(bridge, { name: 'b' });
      await say(bridge, 'b1');
      expect((await del(bridge, '?session=1')).status).toBe(204);
      expect(await texts(bridge, '')).toEqual(['outside', 'b1']);
      const list = await json<SessionListDto>(await fetch(api(bridge, '/sessions')));
      expect(list).toMatchObject({ currentId: 2, outsideEntries: 1, sessions: [{ id: 2 }] });
      expect((await del(bridge, '?session=1')).status).toBe(204);
    });

    it('refuses the current session, current, none and a missing session', async () => {
      const bridge = await start();
      await startSession(bridge, { name: 'a' });
      for (const query of ['?session=1', '?session=current', '?session=none', '']) {
        const response = await del(bridge, query);
        expect(response.status).toBe(400);
        expect((await json<ErrorBodyDto>(response)).error).toMatchObject({
          code: 'INVALID_REQUEST',
          details: { field: 'session' },
        });
      }
    });

    it('answers 404 for an id never given out', async () => {
      const bridge = await start();
      expect((await del(bridge, '?session=9')).status).toBe(404);
    });
  });

  describe('DELETE /speech?session=', () => {
    const clear = (bridge: Bridge, query: string) =>
      fetch(api(bridge, `/speech${query}`), { method: 'DELETE' });

    it('clears the current session, keeping it running, and leaves the rest', async () => {
      const bridge = await start();
      await say(bridge, 'outside');
      await startSession(bridge, { name: 'a' });
      await say(bridge, 'a1');
      await startSession(bridge, { name: 'b' });
      await say(bridge, 'b1');
      await post(bridge, '/markers', { label: 'mark' });
      expect((await clear(bridge, '?session=current')).status).toBe(204);
      expect(await texts(bridge, '')).toEqual(['outside', 'a1']);
      const list = await json<SessionListDto>(await fetch(api(bridge, '/sessions')));
      expect(list).toMatchObject({ currentId: 2, sessions: [{ id: 2, entries: 0 }, { id: 1 }] });
      await say(bridge, 'b2');
      expect(await texts(bridge, 'session=2')).toEqual(['b2']);
    });

    it('clears the current session with active, or everything when none is current', async () => {
      const bridge = await start();
      await say(bridge, 'outside');
      await startSession(bridge, { name: 'a' });
      await say(bridge, 'a1');
      expect((await clear(bridge, '?session=active')).status).toBe(204);
      expect(await texts(bridge, '')).toEqual(['outside']);
      await post(bridge, '/sessions/end');
      expect((await clear(bridge, '?session=active')).status).toBe(204);
      expect(await texts(bridge, '')).toEqual([]);
    });

    it('clears the entries outside sessions while a session is current', async () => {
      const bridge = await start();
      await say(bridge, 'outside');
      await startSession(bridge, { name: 'a' });
      await say(bridge, 'a1');
      expect((await clear(bridge, '?session=none')).status).toBe(204);
      expect(await texts(bridge, '')).toEqual(['a1']);
    });

    it('refuses an ended session, answers 404 for none current or an unknown id', async () => {
      const bridge = await start();
      expect((await clear(bridge, '?session=current')).status).toBe(404);
      await startSession(bridge, { name: 'a' });
      await say(bridge, 'a1');
      await startSession(bridge, { name: 'b' });
      const ended = await clear(bridge, '?session=1');
      expect(ended.status).toBe(400);
      expect((await json<ErrorBodyDto>(ended)).error).toMatchObject({
        details: { field: 'session' },
      });
      expect((await clear(bridge, '?session=9')).status).toBe(404);
      expect(await texts(bridge, '')).toEqual(['a1']);
    });

    it('sends a scoped clear event to the feed of that scope only', async () => {
      const bridge = await start();
      await startSession(bridge, { name: 'a' });
      const abort = new AbortController();
      const open = async (query: string) => {
        const response = await fetch(api(bridge, `/speech/stream${query}`), {
          signal: abort.signal,
        });
        return response.body!.getReader();
      };
      const feedA = await open('?session=1');
      const feedNone = await open('?session=none');
      await clear(bridge, '?session=1');
      const read = async (reader: ReadableStreamDefaultReader<Uint8Array>) =>
        new TextDecoder().decode((await reader.read()).value);
      const first = await read(feedA);
      expect(first).toContain('event: position');
      expect(first + (await read(feedA))).toContain('event: clear\ndata: {"sessionId":1}');
      expect(await read(feedNone)).not.toContain('event: clear');
      abort.abort();
    });
  });
});
