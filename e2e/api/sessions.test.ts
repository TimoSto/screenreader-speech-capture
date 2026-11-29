import { API_PREFIX } from '@screenreader-speech-capture/shared';
import { expect, it } from 'vitest';
import type { BridgeProcess } from '../support/bridge-process.js';
import { speak } from '../support/voice.js';
import {
  clearSpeech,
  deleteSession,
  endSession,
  endSessionById,
  expectError,
  getSpeech,
  listSessions,
  openSpeechStream,
  startSession,
  startTestBridge,
  waitForSpeech,
  waitRequest,
  type SessionScope,
} from './helpers.js';

/** Speaks one line and waits until it is recorded, so it belongs to what is current now. */
async function say(bridge: BridgeProcess, line: string): Promise<void> {
  await speak(bridge.tcpPort, [line]);
  await waitForSpeech(bridge, line);
}

const texts = async (bridge: BridgeProcess, session?: SessionScope) => {
  const query = session === undefined ? '' : `session=${session}`;
  return (await getSpeech(bridge, query)).entries.map((e) => e.text);
};

it('records speech in the current session and lists the session', async () => {
  const bridge = await startTestBridge();
  await say(bridge, 'outside before');
  const [before] = (await getSpeech(bridge)).entries;

  const { replaced, ...started } = await startSession(bridge, 'checkout');
  expect(replaced).toBeNull();
  expect(started).toMatchObject({
    name: 'checkout',
    client: null,
    endedAt: null,
    startSeq: before!.seq,
    entries: 0,
  });
  await say(bridge, 'inside 1');
  await say(bridge, 'inside 2');
  expect((await listSessions(bridge)).currentId).toBe(started.id);
  await endSession(bridge);
  await say(bridge, 'outside after');

  const { entries } = await getSpeech(bridge);
  expect(entries.map((e) => [e.text, e.sessionId])).toEqual([
    ['outside before', null],
    ['inside 1', started.id],
    ['inside 2', started.id],
    ['outside after', null],
  ]);
  expect(await listSessions(bridge)).toMatchObject({
    currentId: null,
    outsideEntries: 2,
    sessions: [
      {
        id: started.id,
        name: 'checkout',
        endedAt: expect.any(String) as string,
        firstSeq: entries[1]!.seq,
        lastSeq: entries[2]!.seq,
        entries: 2,
      },
    ],
  });
});

it('says which session of another client a start replaced, and ends only the current one', async () => {
  const bridge = await startTestBridge();
  const first = await startSession(bridge, 'first', { client: 'runner 1' });
  expect(first.client).toBe('runner 1');

  // A client's own earlier session doesn't count as replaced.
  const own = await startSession(bridge, 'own', { client: 'runner 1' });
  expect(own.replaced).toBeNull();
  const other = await startSession(bridge, 'other', { client: 'runner 2' });
  expect(other.replaced).toMatchObject({
    id: own.id,
    client: 'runner 1',
    endedAt: expect.any(String) as string,
  });

  expect(await endSessionById(bridge, own.id)).toBeNull();
  expect((await listSessions(bridge)).currentId).toBe(other.id);
  expect(await endSessionById(bridge, other.id)).toMatchObject({ id: other.id });
  expect((await listSessions(bridge)).currentId).toBeNull();
});

it('limits list, wait and stream to a session scope', async () => {
  const bridge = await startTestBridge();
  await say(bridge, 'outside line');
  const first = await startSession(bridge, 'first');
  await say(bridge, 'first line');
  await startSession(bridge, 'second');
  await say(bridge, 'second line');

  const scopes: [SessionScope, string][] = [
    [first.id, 'first line'],
    ['current', 'second line'],
    ['active', 'second line'],
    ['none', 'outside line'],
  ];
  for (const [scope, line] of scopes) {
    expect(await texts(bridge, scope), `list ${scope}`).toEqual([line]);
    const waited = await waitRequest(bridge, {
      contains: 'line',
      session: String(scope),
      timeoutMs: '0',
    });
    expect(waited, `wait ${scope}`).toMatchObject({ matched: true, entry: { text: line } });
    // `Last-Event-ID: 0` replays the buffered speech of the scope.
    const stream = await openSpeechStream(bridge, { session: scope, lastEventId: 0 });
    expect(await stream.next(), `stream ${scope}`).toMatchObject({
      event: 'entry',
      data: { text: line },
    });
  }

  await endSession(bridge);
  for (const path of ['/speech?', '/speech/wait?contains=line&', '/speech/stream?']) {
    const response = await fetch(`${bridge.url}${API_PREFIX}${path}session=current`);
    await expectError(response, 404, 'NOT_FOUND');
  }
  // Without a current session, `active` is everything.
  expect(await texts(bridge, 'active')).toEqual(['outside line', 'first line', 'second line']);
});

it('DELETE /speech?session= clears one scope and the session keeps running', async () => {
  const bridge = await startTestBridge();
  await say(bridge, 'outside');
  const session = await startSession(bridge, 'running');
  await say(bridge, 'inside');

  await clearSpeech(bridge, 'current');

  expect(await texts(bridge)).toEqual(['outside']);
  expect(await listSessions(bridge)).toMatchObject({
    currentId: session.id,
    sessions: [{ id: session.id, entries: 0 }],
  });
  await say(bridge, 'inside again');
  expect(await texts(bridge, session.id)).toEqual(['inside again']);

  await clearSpeech(bridge, 'none');
  expect(await texts(bridge)).toEqual(['inside again']);
});

it('DELETE /sessions removes an ended session with its entries, not the current one', async () => {
  const bridge = await startTestBridge();
  await say(bridge, 'outside');
  const ended = await startSession(bridge, 'ended');
  await say(bridge, 'of the ended session');
  const current = await startSession(bridge, 'current');
  await say(bridge, 'of the current session');

  const refused = await deleteSession(bridge, current.id);
  expect(await expectError(refused, 400, 'INVALID_REQUEST')).toMatchObject({
    details: { field: 'session' },
  });
  expect((await deleteSession(bridge, ended.id)).status).toBe(204);

  expect(await texts(bridge)).toEqual(['outside', 'of the current session']);
  expect(await texts(bridge, ended.id)).toEqual([]);
  expect((await listSessions(bridge)).sessions.map((s) => s.id)).toEqual([current.id]);
});
