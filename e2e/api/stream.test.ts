import { expect, it, onTestFinished } from 'vitest';
import { connectVoice, speak } from '../support/voice.js';
import {
  clearSpeech,
  endSession,
  getSpeech,
  openSpeechStream,
  startSession,
  startTestBridge,
  waitForSpeech,
} from './helpers.js';

/** The `entry` event that carries `entry`. */
const entryEvent = (entry: { seq: number }) => ({ event: 'entry', id: entry.seq, data: entry });

it('sends the position first, then each new entry with its seq as the id', async () => {
  const bridge = await startTestBridge();
  await speak(bridge.tcpPort, ['before']);
  const [before] = (await waitForSpeech(bridge, 'before')).entries;

  const stream = await openSpeechStream(bridge);

  expect(await stream.next()).toEqual({ event: 'position', id: before!.seq, data: {} });
  await speak(bridge.tcpPort, ['live 1', 'live 2']);
  const events = await stream.take(2);
  // Not `before`: a new stream starts at its position.
  const { entries } = await waitForSpeech(bridge, 'live 2');
  expect(entries.map((e) => e.text)).toEqual(['before', 'live 1', 'live 2']);
  expect(events).toEqual(entries.slice(1).map(entryEvent));
});

it('replays what was missed after Last-Event-ID, then goes on live', async () => {
  const bridge = await startTestBridge();
  const voice = await connectVoice(bridge.tcpPort);
  onTestFinished(() => voice.close());
  const first = await openSpeechStream(bridge);
  await first.next(); // position
  voice.say('seen');
  const seen = await first.next();
  first.close();
  voice.say('missed 1');
  voice.say('missed 2');
  await waitForSpeech(bridge, 'missed 2');

  const stream = await openSpeechStream(bridge, { lastEventId: seen.id! });

  // Neither a `position` nor `seen` again.
  const replayed = await stream.take(2);
  voice.say('live');
  const live = await stream.next();
  const { entries } = await getSpeech(bridge, `since=${seen.id}`);
  expect(entries.map((e) => e.text)).toEqual(['missed 1', 'missed 2', 'live']);
  expect([...replayed, live]).toEqual(entries.map(entryEvent));
});

it('says truncated before the replay when missed entries were dropped', async () => {
  const bridge = await startTestBridge({ config: { buffer: { maxEntries: 2 } } });
  await speak(bridge.tcpPort, ['one', 'two', 'three', 'four']);
  const [three, four] = (await waitForSpeech(bridge, 'four')).entries;
  // `seq` counts up by one: `two` is the newest dropped entry.
  const two = three!.seq - 1;

  const behind = await openSpeechStream(bridge, { lastEventId: two - 1 });
  const upToDate = await openSpeechStream(bridge, { lastEventId: two });

  expect(await behind.take(3)).toEqual([
    { event: 'truncated', id: undefined, data: {} },
    entryEvent(three!),
    entryEvent(four!),
  ]);
  // Nothing after `two` is missing.
  expect(await upToDate.take(2)).toEqual([entryEvent(three!), entryEvent(four!)]);
});

it('sends a session event when a session starts or ends', async () => {
  const bridge = await startTestBridge();
  const stream = await openSpeechStream(bridge);
  await stream.next(); // position

  const first = await startSession(bridge, 'first');
  const second = await startSession(bridge, 'second');
  await endSession(bridge);

  // Starting the second session ends the first.
  const events = await stream.take(4);
  expect(events.map((e) => [e.event, e.id])).toEqual(Array(4).fill(['session', undefined]));
  expect(events.map((e) => e.data)).toMatchObject([
    { id: first.id, name: 'first', endedAt: null },
    { id: first.id, endedAt: expect.any(String) as string },
    { id: second.id, name: 'second', endedAt: null },
    { id: second.id, endedAt: expect.any(String) as string },
  ]);
});

it('sends a clear event for a whole clear and for a clear of one scope', async () => {
  const bridge = await startTestBridge();
  const session = await startSession(bridge, 'cleared');
  const stream = await openSpeechStream(bridge);
  await stream.next(); // position

  await clearSpeech(bridge, session.id);
  await clearSpeech(bridge, 'none');
  await clearSpeech(bridge);

  expect(await stream.take(3)).toEqual([
    { event: 'clear', id: undefined, data: { sessionId: session.id } },
    { event: 'clear', id: undefined, data: { sessionId: null } },
    { event: 'clear', id: undefined, data: {} },
  ]);
});
