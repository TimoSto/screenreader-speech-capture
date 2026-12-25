import http from 'node:http';
import type { AddressInfo } from 'node:net';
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
    'The speech log is hidden from the screen reader.',
  );
  // On the screen, but not in the accessibility tree.
  await expect(page.getByText('not for the screen reader')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'not for the screen reader' })).toHaveCount(0);
  // The log itself stays, so the keyboard reaches it and can scroll it.
  await expect(page.getByRole('application', { name: 'Speech log' })).toHaveCount(1);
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
