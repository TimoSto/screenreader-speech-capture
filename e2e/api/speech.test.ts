import { API_PREFIX } from '@screenreader-speech-capture/shared';
import { expect, it } from 'vitest';
import { connectVoice, speak } from '../support/voice.js';
import { getSpeech, startTestBridge, waitForSpeech } from './helpers.js';

const FIVE_LINES = ['one', 'two', 'three', 'four', 'five'];

it('GET /speech returns what the voice spoke, decoded with the default code page', async () => {
  const bridge = await startTestBridge();

  // The umlaut checks that the default code page is decoded.
  await speak(bridge.tcpPort, ['Submit, button', 'Eingabefeld, Straße, leer'], { voice: 'e2e' });

  expect(await waitForSpeech(bridge, 'Eingabefeld, Straße, leer')).toMatchObject({
    entries: [
      { text: 'Submit, button', voice: 'e2e' },
      { text: 'Eingabefeld, Straße, leer', voice: 'e2e' },
    ],
    truncated: false,
    hasMore: false,
  });
});

it('decodes the speech with --tcp-encoding', async () => {
  const bridge = await startTestBridge({ args: ['--tcp-encoding', 'utf-8'] });
  // Characters that windows-1252, the default, doesn't have.
  const line = 'Überschrift, Łódź, 日本語';

  await speak(bridge.tcpPort, [line], { encoding: 'utf-8' });

  expect((await waitForSpeech(bridge, line)).entries.map((e) => e.text)).toEqual([line]);
});

it('keeps voice and connection of parallel connections, also without a header', async () => {
  const bridge = await startTestBridge();
  const named = await connectVoice(bridge.tcpPort, { voice: 'named' });
  const headerless = await connectVoice(bridge.tcpPort);

  named.say('named 1');
  headerless.say('headerless 1');
  named.say('named 2');
  headerless.say('headerless 2');
  await Promise.all([named.close(), headerless.close()]);

  // The order across the two connections is not fixed, so wait for the last line of each.
  await waitForSpeech(bridge, 'named 2');
  const { entries } = await waitForSpeech(bridge, 'headerless 2');
  const of = (prefix: string) => entries.filter((e) => e.text.startsWith(prefix));
  expect(of('named').map((e) => [e.text, e.voice])).toEqual([
    ['named 1', 'named'],
    ['named 2', 'named'],
  ]);
  expect(of('headerless').map((e) => [e.text, e.voice])).toEqual([
    ['headerless 1', null],
    ['headerless 2', null],
  ]);
  const ids = (prefix: string) => new Set(of(prefix).map((e) => e.connectionId));
  expect(ids('named').size).toBe(1);
  expect(ids('headerless').size).toBe(1);
  expect(ids('named')).not.toEqual(ids('headerless'));
});

it('pages through the speech with since, limit and hasMore', async () => {
  const bridge = await startTestBridge();
  await speak(bridge.tcpPort, FIVE_LINES);
  await waitForSpeech(bridge, 'five');

  const pages = [];
  let since = 0;
  for (let i = 0; i < 3; i++) {
    const page = await getSpeech(bridge, `since=${since}&limit=2`);
    pages.push([page.entries.map((e) => e.text), page.hasMore, page.truncated]);
    since = page.entries.at(-1)!.seq;
  }

  expect(pages).toEqual([
    [['one', 'two'], true, false],
    [['three', 'four'], true, false],
    [['five'], false, false],
  ]);
  expect(await getSpeech(bridge, `since=${since}`)).toEqual({
    entries: [],
    hasMore: false,
    truncated: false,
  });
});

it('drops the oldest entries of a full buffer and says truncated', async () => {
  const bridge = await startTestBridge({ config: { buffer: { maxEntries: 3 } } });
  await speak(bridge.tcpPort, FIVE_LINES);

  const page = await waitForSpeech(bridge, 'five');
  expect(page.entries.map((e) => e.text)).toEqual(['three', 'four', 'five']);
  expect(page.truncated).toBe(true);

  // `seq` counts up by one, so this is the newest dropped entry: nothing after it is missing.
  const dropped = page.entries[0]!.seq - 1;
  expect((await getSpeech(bridge, `since=${dropped}`)).truncated).toBe(false);
  expect((await getSpeech(bridge, `since=${dropped - 1}`)).truncated).toBe(true);
});

it('DELETE /speech empties the buffer and seq keeps rising', async () => {
  const bridge = await startTestBridge();
  await speak(bridge.tcpPort, ['before 1', 'before 2']);
  const cleared = (await waitForSpeech(bridge, 'before 2')).entries.at(-1)!.seq;

  const response = await fetch(`${bridge.url}${API_PREFIX}/speech`, { method: 'DELETE' });

  expect(response.status).toBe(204);
  // Cleared entries are not missing ones.
  expect(await getSpeech(bridge)).toEqual({ entries: [], hasMore: false, truncated: false });
  await speak(bridge.tcpPort, ['after']);
  const { entries } = await waitForSpeech(bridge, 'after');
  expect(entries.map((e) => e.text)).toEqual(['after']);
  expect(entries[0]!.seq).toBeGreaterThan(cleared);
});
