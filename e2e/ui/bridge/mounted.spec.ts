import { speak } from '../../support/voice.js';
import { expect, open, test } from '../fixtures.js';

// What only the UI the bridge serves under /ui/ on its own port does. The project `standalone`
// leaves this file out.

test('the bare address leads to the UI, and the navigation reaches each page', async ({
  page,
  bridge,
}) => {
  // Such as a file the package lacks, or one the content security policy refuses.
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
  });

  await open(page, bridge.url);

  await expect(page).toHaveURL(`${bridge.url}/ui/`);
  await expect(page).toHaveTitle('Monitor · Speech Capture');
  for (const [link, title] of [
    ['Settings', 'Settings'],
    ['Setup', 'Setup'],
    // A tab of the Setup page.
    ['Instructions', 'Setup instructions'],
    ['Monitor', 'Monitor'],
  ] as const) {
    await page.getByRole('link', { name: link, exact: true }).click();
    await expect(page).toHaveTitle(`${title} · Speech Capture`);
  }
  expect(problems).toEqual([]);
});

test("opened on the bridge's machine, the log is hidden from the screen reader", async ({
  page,
  bridge,
}) => {
  await open(page);

  await speak(bridge.tcpPort, ['not for the screen reader']);

  await expect(page.getByRole('note')).toContainText(
    'The speech log is hidden from the screen reader.',
  );
  // On the screen, but not in the accessibility tree.
  await expect(page.getByText('not for the screen reader')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'not for the screen reader' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Speech log' })).toHaveCount(0);
});
