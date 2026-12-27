// The demo page examples/inaccessible-checkout: what a customer with a screen reader must hear.
// The same tests run on both versions. On the broken one they are expected to fail, at the last
// assertion: take out the `test.fail` line to see how such a failure looks.
import { test, expect } from '@screenreader-speech-capture/client/playwright';
import { checkoutUrl, serveCheckout, versions, type Version } from './checkout-page.js';

/** An announcement may start late: a silence counts only after this time. */
const ANNOUNCEMENT = { firstWithin: 4000, quietFor: 1500 };

/**
 * Called right before the assertion on the bug, not at the top of the test: a step that fails
 * earlier, such as a screen reader that says nothing at all, is then still a failure.
 */
function knownBugIn(version: Version) {
  test.fail(version === 'broken', 'a deliberate bug of the demo page');
}

for (const version of versions) {
  test.describe(version, () => {
    test.beforeEach(async ({ page, screenReader: { gotoAndListen } }) => {
      await serveCheckout(page);
      await gotoAndListen(checkoutUrl(version));
    });

    test('each remove button says what it removes', async ({ page, screenReader: { speech } }) => {
      const removeFrom = (item: string) =>
        page.getByRole('listitem').filter({ hasText: item }).getByRole('button');
      const first = await speech.record(() => removeFrom('Coffee grinder').focus());
      expect(first).toSay({ words: 'Remove coffee grinder' });

      const second = await speech.record(() => page.keyboard.press('Tab'), ANNOUNCEMENT);
      await expect(removeFrom('Paper filters')).toBeFocused();
      expect(second).toSay({ words: 'Remove' });
      knownBugIn(version);
      expect(second).toSay({ words: 'Remove paper filters' });
    });

    test('the highlighted delivery option is announced', async ({
      page,
      screenReader: { speech },
    }) => {
      const delivery = page.getByRole('combobox', { name: 'Delivery' });
      const focused = await speech.record(() => delivery.focus());
      expect(focused).toSay({ words: 'Delivery' });
      await speech.record(() => page.keyboard.press('Enter'), ANNOUNCEMENT);

      const next = await speech.record(() => page.keyboard.press('ArrowDown'), ANNOUNCEMENT);
      await expect(page.getByRole('option', { name: /Express/ })).toHaveClass('active');
      knownBugIn(version);
      expect(next).toSay({ words: 'Express, 15 euros' });
    });

    test('Tab reaches the gift message button', async ({ page, screenReader: { speech } }) => {
      // Playwright finds a button in both versions.
      await expect(page.getByRole('button', { name: 'Add gift message' })).toBeVisible();
      const email = await speech.record(() => page.getByLabel('Email').focus());
      expect(email).toSay({ words: 'Email' });

      const next = await speech.record(() => page.keyboard.press('Tab'), ANNOUNCEMENT);
      expect(next).toSay({ words: 'Add' });
      knownBugIn(version);
      expect(next).toSay({ words: 'Add gift message' });
    });

    test('a refused voucher is announced', async ({ page, screenReader: { speech } }) => {
      await page.getByRole('button', { name: 'Add voucher' }).focus();
      const opened = await speech.record(() => page.keyboard.press('Enter'), ANNOUNCEMENT);
      expect(opened).toSay({ words: 'Code' });
      await speech.record(() => page.keyboard.type('SUMMER'), ANNOUNCEMENT);

      const refused = await speech.record(() => page.keyboard.press('Enter'), ANNOUNCEMENT);
      await expect(page.getByText('This code has expired')).toBeVisible();
      knownBugIn(version);
      expect(refused).toSay({ words: 'This code has expired' });
    });

    test('an applied voucher is announced', async ({ page, screenReader: { speech } }) => {
      await page.getByRole('button', { name: 'Add voucher' }).focus();
      const opened = await speech.record(() => page.keyboard.press('Enter'), ANNOUNCEMENT);
      expect(opened).toSay({ words: 'Code' });
      await speech.record(() => page.keyboard.type('WELCOME'), ANNOUNCEMENT);

      const applied = await speech.record(() => page.keyboard.press('Enter'), ANNOUNCEMENT);
      await expect(page.getByText('Voucher applied')).toBeVisible();
      // Heard in both versions: the focus is back on the button.
      expect(applied).toSay({ words: 'Add voucher' });
      knownBugIn(version);
      expect(applied).toSay({ words: 'Voucher applied' });
    });

    test('the missing email is announced', async ({ page, screenReader: { speech } }) => {
      const button = await speech.record(() =>
        page.getByRole('button', { name: 'Place order' }).focus(),
      );
      expect(button).toSay({ words: 'Place order' });

      const submitted = await speech.record(() => page.keyboard.press('Enter'), ANNOUNCEMENT);
      await expect(page.getByText('Enter a valid address')).toBeVisible();
      knownBugIn(version);
      expect(submitted).toSay({ words: 'Enter a valid address' });
    });
  });
}
