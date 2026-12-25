// Proves the harness: the VM's browser reaches each UI, native keys reach the screen reader, and its
// speech comes back. The use cases of the UI are in docs/ROADMAP.md#m9-e2e-tests-.
import { speak } from '../support/voice.js';
import { getStatus, waitForSpeech } from '../ui/api.js';
import { expect, installedTest, openAndListen, stubbedTest, test } from './harness/fixtures.js';

test('the screen reader reads the UI in front of a second bridge', async ({
  page,
  bridge,
  speechLog,
  screenReader: { speech, recordKeys, keys },
}) => {
  // The UI is reachable from the network: its bridge must not type here.
  const { input } = await getStatus(bridge);
  expect(input.native.available).toBe(false);
  expect(input.focus.available).toBe(false);
  await speak(bridge.tcpPort, ['a line of the fake voice']);
  await waitForSpeech(bridge, 'a line of the fake voice');

  await openAndListen(page, speech);
  await expect(speechLog.cell('a line of the fake voice')).toBeVisible();
  const said = await recordKeys(keys.readTitle);

  expect(said).toSay([{ words: 'Monitor' }, { words: 'Screenreader Speech Capture' }]);
});

stubbedTest(
  'the screen reader reads the UI in front of the stub',
  async ({ page, stub, screenReader: { speech, recordKeys, keys } }) => {
    stub.say('a line of the stub');

    await openAndListen(page, speech);
    await expect(page.getByRole('cell', { name: 'a line of the stub' })).toBeVisible();
    const said = await recordKeys(keys.readTitle);

    expect(said).toSay([{ words: 'Monitor' }, { words: 'Screenreader Speech Capture' }]);
  },
);

installedTest(
  'the screen reader reads the UI installed on the VM',
  async ({ page, screenReader: { speech, recordKeys, keys } }) => {
    await openAndListen(page, speech);
    // By role: the log below repeats what the screen reader read, the banner's text included.
    await expect(page.getByRole('note')).toContainText(
      'The live speech log is hidden from the screen reader.',
    );
    // On this page NVDA's reading on load can pause for seconds mid-page (cause unknown: it didn't
    // reproduce on the stub), so the quiet `openAndListen` waits for doesn't mean it has finished,
    // and a line of it can still come seconds after the next key. Stop the reading first; the long
    // windows take in such a late line, here and before the title.
    await recordKeys(keys.stopSpeech, { firstWithin: 3000, quietFor: 3000 });
    const said = await recordKeys(keys.readTitle, { quietFor: 3000 });

    expect(said).toSay([{ words: 'Monitor' }, { words: 'Screenreader Speech Capture' }]);
  },
);
