// Proves the harness: the VM's browser reaches each UI, native keys reach the screen reader, and its
// speech comes back. The use cases of the UI are in docs/ROADMAP.md#m9-e2e-tests-.
import { speak } from '../support/voice.js';
import { getStatus, waitForSpeech } from '../ui/api.js';
import { expect, installedTest, openAndListen, stubbedTest, test } from './fixtures.js';
import { nvda, spoken } from './nvda.js';

const SILENT = 'What the screen reader said (nothing: is it running with the socket voice?)';

test('the screen reader reads the UI in front of a second bridge', async ({
  page,
  speech,
  recordKeys,
  bridge,
  speechLog,
}) => {
  // The UI is reachable from the network: its bridge must not type here.
  const { input } = await getStatus(bridge);
  expect(input.native.available).toBe(false);
  expect(input.focus.available).toBe(false);
  await speak(bridge.tcpPort, ['a line of the fake voice']);
  await waitForSpeech(bridge, 'a line of the fake voice');

  await openAndListen(page, speech);
  await expect(speechLog.cell('a line of the fake voice')).toBeVisible();
  const said = spoken(await recordKeys(nvda.readTitle));

  expect(said, SILENT).toContain('Monitor');
  expect(said).toContain('Speech Capture');
});

stubbedTest(
  'the screen reader reads the UI in front of the stub',
  async ({ page, speech, recordKeys, stub }) => {
    stub.say('a line of the stub');

    await openAndListen(page, speech);
    await expect(page.getByRole('cell', { name: 'a line of the stub' })).toBeVisible();
    const said = spoken(await recordKeys(nvda.readTitle));

    expect(said, SILENT).toContain('Monitor');
    expect(said).toContain('Speech Capture');
  },
);

installedTest(
  'the screen reader reads the UI installed on the VM',
  async ({ page, speech, recordKeys }) => {
    await openAndListen(page, speech);
    // By role: the log below repeats what the screen reader read, the banner's text included.
    await expect(page.getByRole('note')).toContainText(
      'The speech log is hidden from the screen reader.',
    );
    const said = spoken(await recordKeys(nvda.readTitle));

    expect(said, SILENT).toContain('Monitor');
    expect(said).toContain('Speech Capture');
  },
);
