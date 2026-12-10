import type { Page } from '@playwright/test';
import { expect, open, test } from './fixtures.js';

/** A row of the Setup check, by its label. */
const row = (page: Page, label: string) =>
  page.getByRole('list', { name: 'Setup status' }).getByRole('listitem').filter({ hasText: label });

test('the check warns about a listener that is down and input that is not available', async ({
  page,
  stub,
}) => {
  const { status } = stub;
  stub.status = {
    ...status,
    tcp: { ...status.tcp, listening: false },
    input: {
      native: { available: false, backend: null, reason: 'robotjs could not be loaded' },
      focus: { available: false, backend: null, reason: 'only on Windows' },
    },
  };

  await open(page, './setup');

  for (const [label, state] of [
    ['Speech listener', 'Not listening on port 4449'],
    ['Native input', 'Not available: robotjs could not be loaded'],
    ['Window focus', 'Not available: only on Windows'],
  ] as const) {
    await expect(row(page, label), label).toContainText(`Warning: ${state}`);
    await expect(
      row(page, label).getByRole('link', { name: new RegExp(`\\(help for ${label}\\)`) }),
    ).toBeVisible();
  }
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.getByText('Checked: 3 warnings.')).toBeVisible();
});

test('the check shows a service that runs and warns about one that failed', async ({
  page,
  stub,
}) => {
  const { status } = stub;
  stub.status = {
    ...status,
    playwright: { ...status.playwright, state: 'running' },
    mcp: { ...status.mcp, state: 'failed' },
  };

  await open(page, './setup');

  await expect(row(page, 'Playwright server')).toContainText('Running, version 1.65.1');
  await expect(row(page, 'Playwright server')).not.toContainText('Warning');
  await expect(row(page, 'Playwright MCP')).toContainText('Warning: Failed, version 0.0.86');
});

test('the instructions give the commands for Playwright and MCP while they are on', async ({
  page,
  stub,
}) => {
  const { status } = stub;
  stub.status = {
    ...status,
    playwright: { ...status.playwright, state: 'running', version: '1.62.0' },
    mcp: { ...status.mcp, state: 'running' },
  };

  await open(page, './setup/instructions');

  // The tests need the version the bridge runs.
  await expect(
    page.getByText(
      'npm i -D --save-exact @screenreader-speech-capture/client @playwright/test@1.62.0 @types/node',
    ),
  ).toBeVisible();
  // Opened over loopback, the address is the bridge's own host (which one depends on the machine).
  await expect(page.getByText(/"url": "http:\/\/[^<"]+:5151\/playwright-mcp"/)).toBeVisible();
  await expect(page.getByText('<vm-ip>')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copy the test packages command' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy the MCP add command' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy the MCP configuration' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Turn on .* in Settings\.$/ })).toHaveCount(0);
});
