import { setTimeout as sleep } from 'node:timers/promises';
import { expect, it, onTestFinished } from 'vitest';
import { connectVoice, speak } from '../support/voice.js';
import { addMarker, getSpeech, startTestBridge, waitForSpeech, waitRequest } from './helpers.js';

it('a pending wait matches speech that arrives later', async () => {
  const bridge = await startTestBridge();
  let answered = false;
  const waiting = waitRequest(bridge, { contains: 'Submit', timeoutMs: '10000' }).finally(
    () => (answered = true),
  );
  // The bridge doesn't say when a wait has arrived, so give it time to be pending.
  await sleep(300);
  const voice = await connectVoice(bridge.tcpPort);
  onTestFinished(() => voice.close());

  voice.say('Cancel, button');
  await waitForSpeech(bridge, 'Cancel, button');
  expect(answered).toBe(false);
  voice.say('Submit, button');

  expect(await waiting).toMatchObject({ matched: true, entry: { text: 'Submit, button' } });
});

it('buffered speech after since matches at once, also with normalize and regex', async () => {
  const bridge = await startTestBridge();
  await speak(bridge.tcpPort, ['Submit, button', 'Edit, Name, blank', 'Submit,  BUTTON']);
  await waitForSpeech(bridge, 'Submit,  BUTTON');
  const [first, second, third] = (await getSpeech(bridge)).entries;
  // `timeoutMs: 0` doesn't wait for anything new: only the buffer can match.
  const find = (query: Record<string, string>) => waitRequest(bridge, { ...query, timeoutMs: '0' });
  const after = String(first!.seq);

  // The oldest match after `since` wins.
  expect(await find({ contains: 'Submit' })).toEqual({ matched: true, entry: first });
  expect(await find({ contains: 'Submit', since: after })).toEqual({
    matched: true,
    entry: third,
  });
  // Without `normalize`, case and whitespace count.
  expect(await find({ contains: 'submit, button' })).toMatchObject({ matched: false });
  expect(await find({ contains: 'submit, button', since: after, normalize: '1' })).toEqual({
    matched: true,
    entry: third,
  });
  expect(await find({ regex: '^Edit, .*blank$' })).toEqual({ matched: true, entry: second });
});

it('a timeout answers with the entries seen, and a marker never matches', async () => {
  const bridge = await startTestBridge();
  await speak(bridge.tcpPort, ['Cancel, button']);
  await waitForSpeech(bridge, 'Cancel, button');
  await addMarker(bridge, 'Submit, button');
  const { entries } = await getSpeech(bridge);

  const result = await waitRequest(bridge, { contains: 'Submit', timeoutMs: '200' });

  expect(result).toEqual({ matched: false, entries, omitted: 0 });
  expect(entries.map((e) => e.kind)).toEqual(['speech', 'marker']);
  // Only what comes after `since` was seen.
  const since = String(entries.at(-1)!.seq);
  expect(await waitRequest(bridge, { contains: 'Cancel', since, timeoutMs: '0' })).toEqual({
    matched: false,
    entries: [],
    omitted: 0,
  });
});
