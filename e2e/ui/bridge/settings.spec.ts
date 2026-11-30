import fs from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { getConfig, updateConfig } from '../api.js';
import { expect, open, test } from '../fixtures.js';

const readJson = async (file: string): Promise<unknown> =>
  JSON.parse(await fs.readFile(file, 'utf8'));

/**
 * Chooses an option of the dropdown named `name`. Its menu unfolds for half a second, and a click
 * on an option that is still moving can select nothing, so this waits for the menu's `opened` event.
 */
async function choose(page: Page, name: string, option: string): Promise<void> {
  const dropdown = page.getByRole('combobox', { name });
  // Listening before the click, so the event can't be missed. It doesn't bubble: capture it.
  const opened = await page.evaluateHandle(() => ({
    done: new Promise<void>((resolve) => {
      const window = globalThis as unknown as EventTarget;
      window.addEventListener('opened', () => resolve(), { capture: true, once: true });
    }),
  }));
  await dropdown.click();
  await opened.evaluate(({ done }) => done);
  await page.getByRole('option', { name: option }).click();
  await expect(dropdown).toContainText(option);
}

test('saved settings go to the config file, wait for a restart and apply with it', async ({
  page,
  bridge,
  restartBridge,
}) => {
  await open(page, './settings');
  const size = page.getByRole('textbox', { name: 'Speech buffer size' });

  await size.fill('500');
  await choose(page, 'Text encoding', 'utf-8 (Unicode)');
  await page.getByRole('button', { name: 'Save speech capture settings' }).click();

  await expect(page.getByText('Saved. Restart the bridge to apply.')).toBeVisible();
  expect(await readJson(bridge.configFile)).toEqual({
    buffer: { maxEntries: 500 },
    tcp: { encoding: 'utf-8' },
  });

  // Another client saves a setting the page has no field for.
  await updateConfig(bridge, { tcp: { maxLineBytes: 2048 } });
  await open(page, './settings');

  const waiting = page.getByRole('region', { name: '3 changes wait for a restart' });
  for (const change of [
    'Speech buffer size: 10000 → 500.',
    'Text encoding: windows-1252 → utf-8.',
    'tcp.maxLineBytes: 65536 → 2048.',
  ]) {
    await expect(waiting.getByRole('listitem').filter({ hasText: change })).toBeVisible();
  }
  await expect(size).toHaveValue('500');
  await expect(size).toHaveAccessibleDescription(/Restart pending, in use: 10000\./);

  const restarted = await restartBridge();
  await waiting.getByRole('button', { name: 'Check again' }).click();

  await expect(page.getByText('No changes wait for a restart.')).toBeVisible();
  await expect(waiting).toHaveCount(0);
  await expect(size).toHaveValue('500');
  await expect(size).not.toHaveAccessibleDescription(/Restart pending/);
  expect(await getConfig(restarted)).toMatchObject({
    buffer: { maxEntries: 500 },
    tcp: { encoding: 'utf-8', maxLineBytes: 2048 },
  });
});

test.describe(() => {
  test.use({ bridgeOptions: { args: ['--tcp-encoding', 'utf-8'] } });

  test('a setting a flag sets is shown as text, not as a field', async ({ page }) => {
    await open(page, './settings');

    const capture = page.getByRole('region', { name: 'Speech capture' });
    // The harness sets the TCP port with a flag too, to a free one.
    await expect(capture.getByRole('definition')).toHaveText([
      '0',
      /Set by --tcp-port/,
      'utf-8',
      /Set by --tcp-encoding/,
    ]);
    await expect(capture.getByRole('textbox', { name: 'TCP port' })).toHaveCount(0);
    await expect(capture.getByRole('combobox', { name: 'Text encoding' })).toHaveCount(0);
    await expect(capture.getByRole('textbox', { name: 'Speech buffer size' })).toBeVisible();
  });
});

test('the color theme applies at once and stays after a reload', async ({ page }) => {
  await open(page, './settings');
  // Not "Dark high contrast".
  const dark = page.getByRole('radio', { name: /^Dark Default/ });
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-theme', 'light');

  await dark.check();

  await expect(root).toHaveAttribute('data-theme', 'dark');
  await open(page, './settings');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(dark).toBeChecked();
});
