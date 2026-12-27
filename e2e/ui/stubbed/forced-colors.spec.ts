import type { Locator, Page } from '@playwright/test';
import type { SessionDto } from '@screenreader-speech-capture/shared';
import { expect, open, test } from './fixtures.js';

// Windows contrast themes ("forced colors") replace the page's colors, so what only a background or
// a transparent border says is lost. The tests compare what has to differ, not the system's colors,
// which are the user's choice.

const LIVE: SessionDto = {
  id: 7,
  name: 'checkout',
  run: null,
  client: null,
  startedAt: '2026-01-01T00:00:00.000Z',
  endedAt: null,
  startSeq: 0,
  firstSeq: null,
  lastSeq: null,
  entries: 0,
};

/** The browser's function, which the tests' types (no DOM) don't know. */
interface Window {
  getComputedStyle(
    element: unknown,
    pseudo?: string,
  ): { getPropertyValue(property: string): string };
}

const style = (locator: Locator, property: string, pseudo?: string): Promise<string> =>
  locator.evaluate(
    (element, options) =>
      (globalThis as unknown as Window)
        .getComputedStyle(element, options.pseudo)
        .getPropertyValue(options.property),
    { property, pseudo },
  );

/** The background color, or `none`: forced, a transparent one keeps its alpha but not its color. */
async function background(locator: Locator, pseudo?: string): Promise<string> {
  const color = await style(locator, 'background-color', pseudo);
  return color.endsWith(', 0)') && color.startsWith('rgba') ? 'none' : color;
}

/** What can't be seen: no background, or the page's own. */
const unseen = async (page: Page) => ['none', await background(page.locator('body'))];

const railItem = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name });

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`a ${colorScheme} contrast theme`, () => {
    test.use({ colorScheme, contextOptions: { forcedColors: 'active' } });

    // The app's high-contrast themes give every item of the rail a border.
    for (const theme of ['light', 'dark-high-contrast']) {
      test(`only the current page stands out in the rail, app theme ${theme}`, async ({ page }) => {
        await page.addInitScript({ content: `localStorage.setItem('sr-theme', '${theme}')` });
        await open(page, './settings');
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        const hidden = await unseen(page);
        const current = railItem(page, 'Settings').locator('.indicator');
        const other = railItem(page, 'Setup').locator('.indicator');

        expect(hidden).not.toContain(await background(current));
        expect(await style(current.locator('md-icon'), 'color')).not.toBe(
          await background(current),
        );
        expect(hidden).toContain(await background(other));
        expect(hidden).toContain(await style(other, 'border-top-color'));
      });
    }

    test('only the current tab stands out, and its focus ring shows', async ({ page }) => {
      await open(page, './setup');
      const hidden = await unseen(page);
      const tabs = page.getByRole('navigation', { name: 'Setup' });
      const current = tabs.getByRole('link', { name: 'Check' });
      const other = tabs.getByRole('link', { name: 'Instructions' });

      expect(hidden).not.toContain(await background(current));
      expect(await style(current, 'color')).not.toBe(await background(current));
      expect(hidden).toContain(await background(other));
      expect(await style(other, 'border-bottom-width')).toBe('0px');

      // By keyboard, so the browser shows the ring.
      await other.focus();
      await page.keyboard.press('Shift+Tab');
      await expect(current).toBeFocused();
      expect(await style(current, 'outline-style')).toBe('solid');
      // A system color, like the ring of the other tab, not the app's own.
      const ring = await style(current, 'outline-color');
      await page.keyboard.press('Tab');
      await expect(other).toBeFocused();
      expect(ring).toBe(await style(other, 'outline-color'));
    });

    test('the sessions pane and the selected session have an outline', async ({ page }) => {
      await open(page);
      const pane = page.getByRole('region', { name: 'Sessions' });
      const selected = pane.getByRole('option', { selected: true });

      await expect(pane).toHaveCSS('border-top-width', '2px');
      await expect(selected).toHaveCSS('outline-style', 'solid');
      await expect(selected).toHaveCSS('outline-width', '2px');
    });

    test('the dot of a live session shows', async ({ page, stub }) => {
      stub.sessions = { sessions: [LIVE], currentId: 7, outsideEntries: 0 };
      await open(page);
      const row = page.getByRole('option', { name: /^checkout/ });

      expect(await unseen(page)).not.toContain(await background(row.locator('.dot')));
    });

    test('the status chip shows its state, also in a narrow window', async ({ page, stub }) => {
      await page.setViewportSize({ width: 600, height: 700 });
      const chip = page.getByRole('list', { name: 'Bridge status' }).getByRole('listitem');
      const icon = chip.locator('md-icon');

      stub.setPlaywright('starting');
      await open(page);
      await expect(chip).toContainText('starting');
      const starting = await icon.textContent();

      stub.setPlaywright('running');
      await open(page);
      await expect(chip).toContainText('running');
      await expect(icon).toBeVisible();
      expect(await icon.textContent()).not.toBe(starting);

      stub.setPlaywright('crashed');
      await open(page);
      await expect(chip.locator('.chip-label')).toHaveText(/crashed$/);
      await expect(chip.locator('.chip-label')).toBeVisible();
    });

    test('the chosen color theme has a visible radio mark', async ({ page }) => {
      await open(page, './settings');
      const chosen = page.locator('.option', { has: page.getByRole('radio', { checked: true }) });

      expect(await unseen(page)).not.toContain(
        await background(chosen.locator('.mark'), '::after'),
      );
    });

    test('a command block has an edge', async ({ page }) => {
      await open(page, './setup/instructions');

      await expect(page.locator('.command').first()).toHaveCSS('border-top-width', '1px');
    });
  });
}
