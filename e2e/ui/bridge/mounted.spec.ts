import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { speak } from '../../support/voice.js';
import { endSession, startSession, waitForSpeech } from '../api.js';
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
  await expect(page).toHaveTitle('Monitor · Screenreader Speech Capture');
  for (const [link, title] of [
    ['Settings', 'Settings'],
    ['Setup', 'Setup'],
    // A tab of the Setup page.
    ['Instructions', 'Setup instructions'],
    ['Monitor', 'Monitor'],
  ] as const) {
    await page.getByRole('link', { name: link, exact: true }).click();
    await expect(page).toHaveTitle(`${title} · Screenreader Speech Capture`);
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
    'The live speech log is hidden from the screen reader.',
  );
  // On the screen, but not in the accessibility tree.
  await expect(page.getByText('not for the screen reader')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'not for the screen reader' })).toHaveCount(0);
  // The log itself stays, so the keyboard reaches it and can scroll it.
  await expect(page.getByRole('application', { name: 'Speech log' })).toHaveCount(1);
});

test("on the bridge's machine, a paused log can be read and stays as it is until it resumes", async ({
  page,
  bridge,
}) => {
  await speak(bridge.tcpPort, ['before the pause']);
  await open(page);
  await expect(page.getByText('before the pause')).toBeVisible();

  await page.getByRole('button', { name: 'Pause log' }).click();
  await expect(page.getByRole('note')).toContainText('The log is paused');
  await expect(page.getByRole('cell', { name: 'before the pause' })).toBeVisible();

  // What is read is recorded. A session that starts doesn't replace the paused log either.
  await speak(bridge.tcpPort, ['after the pause']);
  await expect(page.getByText('Log paused. 1 new entry.')).toBeVisible();
  await startSession(bridge, 'a new test');
  await expect(page.getByRole('option', { name: /a new test/ })).toBeVisible();
  await expect(page.getByText('after the pause')).toHaveCount(0);
  await expect(page.getByRole('cell', { name: 'before the pause' })).toBeVisible();

  // Resumed, it follows the current session again, hidden.
  await page.getByRole('button', { name: 'Resume log' }).click();
  await expect(page.getByRole('heading', { level: 2, name: /^a new test/ })).toBeVisible();
  await expect(page.getByRole('application', { name: 'Speech log' })).toHaveCount(1);
});

test("on the bridge's machine, the log of an ended session can be read", async ({
  page,
  bridge,
}) => {
  const { id } = await startSession(bridge, 'an ended test');
  await speak(bridge.tcpPort, ['a line of the ended test']);
  await waitForSpeech(bridge, 'a line of the ended test');
  await endSession(bridge);
  await open(page, `./?session=${id}`);
  await expect(page.getByRole('cell', { name: 'a line of the ended test' })).toBeVisible();
  await expect(page.getByRole('note')).toContainText('This session has ended');
  await expect(page.getByRole('button', { name: 'Pause log' })).toHaveCount(0);
});

test("on the bridge's machine, the log of a session that ends while it is shown can be read", async ({
  page,
  bridge,
}) => {
  const { id } = await startSession(bridge, 'a shown test');
  await speak(bridge.tcpPort, ['a line of the shown test']);
  await open(page, `./?session=${id}`);
  await expect(page.getByText('a line of the shown test')).toBeVisible();
  await expect(page.getByRole('note')).toContainText('hidden from the screen reader');

  await speak(bridge.tcpPort, ['its last line']);
  await waitForSpeech(bridge, 'its last line');
  await page.getByRole('button', { name: `End session #${id}` }).click();
  await page.getByRole('button', { name: 'End session', exact: true }).click();

  await expect(page.getByRole('note')).toContainText('This session has ended');
  await expect(page.getByRole('cell', { name: 'a line of the shown test' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'its last line' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause log' })).toHaveCount(0);

  // What is said now is not added to it.
  await speak(bridge.tcpPort, ['after the end']);
  await waitForSpeech(bridge, 'after the end');
  await expect(page.getByText('after the end')).toHaveCount(0);
});

// docs/usage/security.md#host-and-origin: a page from another site can make the browser send a
// read to the UI's data routes. The browser sends `Sec-Fetch-Site` to a loopback address.
test("another site's page can't reach the UI's data routes, but a link to a page works", async ({
  page,
  bridge,
}) => {
  const foreign = http.createServer((_req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end('<a id="link" href="' + bridge.url + '/ui/">UI</a>');
  });
  await new Promise<void>((resolve) => foreign.listen(0, 'localhost', resolve));
  try {
    const { port } = foreign.address() as AddressInfo;
    const statuses = new Map<string, number>();
    page.on('response', (response) => statuses.set(response.url(), response.status()));

    await page.goto(`http://localhost:${port}/`);
    const reads = ['/ui/api/speech', '/ui/api/speech/stream', '/ui/api/status', '/api/v1/status'];
    await page.evaluate(
      async ([base, paths]) => {
        for (const path of paths) await fetch(base + path, { mode: 'no-cors' });
      },
      [bridge.url, reads] as const,
    );
    for (const path of reads) expect(statuses.get(bridge.url + path), path).toBe(403);

    await page.locator('#link').click();
    await expect(page).toHaveURL(`${bridge.url}/ui/`);
    await expect(page).toHaveTitle('Monitor · Screenreader Speech Capture');
  } finally {
    foreign.close();
  }
});
