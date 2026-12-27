// axe-core finds nothing on the page with the bugs (examples/inaccessible-checkout), in any state.
// Playwright's own `test`: it runs in this machine's Chrome and needs no VM.
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import type { AxeResults } from 'axe-core';
import { checkoutUrl, serveCheckout, versions } from './checkout-page.js';

const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

/** What axe reports with its default rules: violations, and what it wants a person to look at. */
async function scan(page: Page) {
  const { violations, incomplete, passes } = await page.evaluate<AxeResults>('axe.run()');
  const ids = (results: AxeResults['violations']) => results.map(({ id }) => id);
  expect(passes.length).toBeGreaterThan(0);
  return { violations: ids(violations), needsReview: ids(incomplete) };
}

const nothing = { violations: [], needsReview: [] };

for (const version of versions) {
  test.describe(version, () => {
    test.beforeEach(async ({ page }) => {
      await serveCheckout(page);
      await page.goto(checkoutUrl(version));
      await page.addScriptTag({ path: axePath });
    });

    test('axe finds nothing when the page has loaded', async ({ page }) => {
      expect(await scan(page)).toEqual(nothing);
    });

    test('axe finds nothing with an option highlighted', async ({ page }) => {
      await page.getByRole('combobox', { name: 'Delivery' }).press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect(page.getByRole('option', { name: /Express/ })).toHaveClass('active');
      expect(await scan(page)).toEqual(nothing);
    });

    test('axe finds nothing with the gift message open', async ({ page }) => {
      await page.getByRole('button', { name: 'Add gift message' }).click();
      await expect(page.getByLabel('Gift message')).toBeFocused();
      expect(await scan(page)).toEqual(nothing);
    });

    test('axe finds nothing with the voucher refused', async ({ page }) => {
      await page.getByRole('button', { name: 'Add voucher' }).press('Enter');
      await page.getByLabel('Code').fill('SUMMER');
      await page.keyboard.press('Enter');
      // Playwright finds the status in both versions, also behind the dialog.
      await expect(page.getByRole('status').filter({ hasText: 'expired' })).toBeVisible();
      expect(await scan(page)).toEqual(nothing);
    });

    test('axe finds nothing with the voucher applied', async ({ page }) => {
      await page.getByRole('button', { name: 'Add voucher' }).press('Enter');
      await page.getByLabel('Code').fill('WELCOME');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('status').filter({ hasText: 'Voucher applied' })).toBeVisible();
      expect(await scan(page)).toEqual(nothing);
    });

    test('axe finds nothing with the email error shown', async ({ page }) => {
      await page.getByRole('button', { name: 'Place order' }).press('Enter');
      await expect(page.getByText('Enter a valid address')).toBeVisible();
      expect(await scan(page)).toEqual(nothing);
    });
  });
}
