import { connectVoice, speak } from '../../support/voice.js';
import { waitForSpeech } from '../api.js';
import { expect, open, test } from '../fixtures.js';

// Never press "Send Insert+T": the built bridge would type on the machine that runs the tests.

test('the check shows the listener, the services that are off and a voice once it has spoken', async ({
  page,
  bridge,
}) => {
  await open(page, './setup');
  const rows = page.getByRole('list', { name: 'Setup status' }).getByRole('listitem');
  const row = (label: string) => rows.filter({ hasText: label });
  await expect(row('Speech listener')).toContainText(
    `Listening on port ${bridge.tcpPort} (windows-1252)`,
  );
  await expect(row('Voice connected')).toContainText('None yet');
  await expect(row('Playwright server')).toContainText('Off');
  await expect(row('Playwright MCP')).toContainText('Off');

  // It stays connected, like the voice of a running screen reader.
  const voice = await connectVoice(bridge.tcpPort, { voice: 'e2e' });
  voice.say('hello');
  await waitForSpeech(bridge, 'hello');
  await page.getByRole('button', { name: 'Check again' }).click();

  await expect(row('Voice connected')).toContainText('1 connection (voice e2e)');
  await voice.close();
});

test('Listen shows what the voice speaks from then on', async ({ page, bridge, mounted }) => {
  await speak(bridge.tcpPort, ['earlier speech']);
  await waitForSpeech(bridge, 'earlier speech');
  await open(page, './setup');

  await page.getByRole('button', { name: 'Listen', exact: true }).click();
  await expect(page.getByText('Listening. Make the screen reader speak')).toBeVisible();
  await speak(bridge.tcpPort, ['Window title']);

  // The bridge's own UI hides what arrived from the screen reader, like the speech log.
  const hidden = { includeHidden: mounted };
  const heard = page.getByRole('list', { name: 'Speech that arrived', ...hidden });
  await expect(heard.getByRole('listitem', hidden)).toHaveText(['Window title']);
  await expect(page.getByText('Speech arrived.')).toBeVisible();
});

test('the help for a missing voice jumps to the screen reader steps', async ({ page }) => {
  await open(page, './setup');
  await page.getByRole('link', { name: /help for Voice connected/ }).click();

  await expect(page.getByRole('heading', { name: 'Screen reader', level: 2 })).toBeFocused();
});

test("the instructions use the bridge's values", async ({ page, bridge }) => {
  await open(page, './setup/instructions');

  // The bridge listens on another port than the default; the voice ids stay the same, the names hold the port.
  const port = bridge.tcpPort;
  const name = `Text To Socket 127.0.0.1:${port}`;
  await expect(
    page.getByText(
      `text-to-socket-engine-add-voice sscEnglish "${name} (English)" 127.0.0.1 ${port} voice=sscEnglish`,
    ),
  ).toBeVisible();
  await expect(
    page.getByText(
      `text-to-socket-engine-add-voice sscGerman "${name} (German)" 127.0.0.1 ${port} voice=sscGerman`,
    ),
  ).toBeVisible();
  await expect(
    page.getByText('text-to-socket-engine-remove-voice textToSocketVoice'),
  ).toBeVisible();
  await expect(
    page.getByText(`English: NVDA lists it as ${name} (English), JAWS as sscEnglish.`),
  ).toBeVisible();
  await expect(
    page.getByText(`German: NVDA lists it as ${name} (German), JAWS as sscGerman.`),
  ).toBeVisible();
  // Both services are off, so there is nothing to copy for them.
  await expect(page.getByText('The Playwright server is off.')).toBeVisible();
  await expect(page.getByText('Playwright MCP is off.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy the test packages command' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copy the MCP add command' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copy the MCP configuration' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Turn on the Playwright server in Settings.' }).click();

  await expect(page).toHaveTitle('Settings · Speech Capture');
});
