import type { Locator, Page } from '@playwright/test';
import type { SessionDto } from '@screenreader-speech-capture/shared';
import { expect, open, test } from './fixtures.js';

// Small windows, which is also what high browser zoom gives: a 1280px wide window at 400% is 320 CSS
// pixels wide (WCAG 2.2, 1.4.10 Reflow). Everything stays reachable, without scrolling sideways.

const WINDOWS = [
  { width: 640, height: 512 }, // 1280x1024 at 200%
  { width: 480, height: 237 }, // a maximized window on a full HD screen at 400%
  // 1280x1024 at 400%: 320px, less a 15px scrollbar, which headless Chromium doesn't show.
  { width: 305, height: 256 },
  { width: 360, height: 740 }, // a phone
  { width: 1280, height: 400 }, // wide, but low
  { width: 820, height: 520 }, // just too large for the compact layout
];

const session = (id: number): SessionDto => ({
  id,
  name: `checkout with a long name that needs more than one line ${id}`,
  run: null,
  client: null,
  startedAt: '2026-01-01T00:00:00.000Z',
  endedAt: '2026-01-01T00:01:00.000Z',
  startSeq: 0,
  firstSeq: null,
  lastSeq: null,
  entries: 0,
});

/** What the tests read of an element; their types have no DOM. */
interface Box {
  scrollWidth: number;
  clientWidth: number;
  scrollHeight: number;
  clientHeight: number;
  scrollTop: number;
}

const box = (locator: Locator): Promise<Box> =>
  locator.evaluate((element) => {
    const { scrollWidth, clientWidth, scrollHeight, clientHeight, scrollTop } =
      element as unknown as Box;
    return { scrollWidth, clientWidth, scrollHeight, clientHeight, scrollTop };
  });

/** The DOM the next function uses, which the tests' types don't have. */
interface FocusWindow {
  innerHeight: number;
  document: {
    activeElement: FocusElement;
    body: FocusElement;
    querySelectorAll(selector: string): Iterable<FocusElement>;
  };
}
interface FocusElement {
  localName: string;
  shadowRoot: { activeElement: FocusElement | null } | null;
  getBoundingClientRect(): { top: number; bottom: number; height: number };
}

/** The control with the focus and how much of its height is in the window; `null` without one. */
const focusedControl = (page: Page): Promise<{ id: string; visible: number } | null> =>
  page.evaluate(() => {
    const { document, innerHeight } = globalThis as unknown as FocusWindow;
    const active = document.activeElement;
    if (active === document.body) return null;
    // A Material field's own input: the field also holds its help text.
    const inner = active.shadowRoot?.activeElement ?? active;
    const { top, bottom, height } = inner.getBoundingClientRect();
    const shown = Math.min(bottom, innerHeight) - Math.max(top, 0);
    return {
      id: `${active.localName} ${[...document.querySelectorAll('*')].indexOf(active)}`,
      // What is higher than the window can only fill it.
      visible: shown / Math.min(height, innerHeight),
    };
  });

/** Neither the page nor an area in it scrolls sideways. */
async function expectNoSidewaysScroll(page: Page): Promise<void> {
  for (const area of await page.locator('html, main, .pane, .scroll, .listbox').all()) {
    const { scrollWidth, clientWidth } = await box(area);
    expect(scrollWidth, area.toString()).toBeLessThanOrEqual(clientWidth);
  }
}

/** Pages opened on the bridge's machine have the banner above the log; the bridge says so. */
const asLocal = (page: Page) => page.setExtraHTTPHeaders({ 'x-sr-bridge-local': '1' });

test('the status chip shows each state with an icon of its own', async ({ page, stub }) => {
  await page.setViewportSize({ width: 320, height: 256 });
  const chip = page.getByRole('list', { name: 'Bridge status' }).getByRole('listitem');
  const icon = chip.locator('md-icon');
  const icons = new Set<string | null>();
  const widths = new Set<number>();
  /** Opens the page and notes what its chip looks like. */
  const look = async (description: string) => {
    await open(page);
    await expect(chip).toContainText(description);
    await expect(chip.locator('.chip-label')).toBeHidden();
    // The icon itself, not the placeholder until its font is loaded.
    await expect(page.locator('html[data-icons-ready]')).toBeAttached();
    await expect(icon).toBeVisible();
    await expect(icon).not.toHaveCSS('color', 'rgba(0, 0, 0, 0)');
    icons.add(await icon.textContent());
    widths.add((await chip.boundingBox())!.width);
  };

  for (const state of ['running', 'starting', 'crashed'] as const) {
    stub.setPlaywright(state);
    await look(`, ${state}`);
  }
  stub.down();
  await look('Bridge unreachable');

  expect(icons.size).toBe(4);
  expect(widths.size).toBe(1);
});

for (const viewport of WINDOWS) {
  test.describe(`a window of ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    for (const local of [false, true]) {
      test(`the log can be read and scrolled, ${local ? 'below the banner' : 'without a banner'}`, async ({
        page,
        stub,
      }) => {
        stub.sessions = {
          sessions: Array.from({ length: 12 }, (_, index) => session(12 - index)),
          currentId: null,
          outsideEntries: 40,
        };
        stub.setPlaywright('crashed');
        for (let line = 1; line <= 40; line++) stub.say(`line ${line}, a button to press`);
        if (local) await asLocal(page);
        await open(page);

        const log = page.getByRole(local ? 'application' : 'region', { name: 'Speech log' });
        const row = (line: number) => log.getByText(`line ${line}, a button to press`);
        await expect(row(40)).toBeAttached();
        await expect(page.getByRole('note')).toHaveCount(local ? 1 : 0);
        // The status sits beside the title, not on a line of its own.
        const title = await page.locator('header .title').boundingBox();
        const chip = await page
          .getByRole('list', { name: 'Bridge status' })
          .getByRole('listitem')
          .boundingBox();
        expect(chip!.x).toBeGreaterThanOrEqual(title!.x + title!.width);
        expect(chip!.y).toBeLessThan(title!.y + title!.height);

        let last = 40;
        for (const sessions of ['expanded', 'collapsed']) {
          await test.step(`sessions ${sessions}`, async () => {
            if (sessions === 'collapsed')
              await page.getByRole('button', { name: 'Collapse sessions' }).click();
            await expectNoSidewaysScroll(page);

            // Scrolled up by keyboard, the log no longer follows.
            await log.focus();
            await expect(log).toBeInViewport({ ratio: 0.9 });
            await page.keyboard.press('Home');
            await expect(row(1)).toBeInViewport({ ratio: 1 });
            const { clientHeight, scrollHeight } = await box(log);
            expect(clientHeight, 'room for the header and some rows').toBeGreaterThanOrEqual(100);
            expect(scrollHeight).toBeGreaterThan(clientHeight);

            await page.getByRole('button', { name: 'Jump to latest' }).click();
            await expect(row(last)).toBeInViewport({ ratio: 1 });
            await expect(log).toBeFocused();

            stub.say(`line ${++last}, a button to press`);
            await expect(row(last)).toBeInViewport({ ratio: 1 });
          });
        }
      });
    }

    test('every page fits its width, also with more text spacing', async ({ page, stub }) => {
      stub.setPlaywright('crashed');
      for (const path of ['./', './settings', './setup', './setup/instructions', './nothing']) {
        await open(page, path);
        await expectNoSidewaysScroll(page);
        // WCAG 2.2, 1.4.12 Text Spacing.
        await page.addStyleTag({
          content: `* { line-height: 1.5 !important; letter-spacing: 0.12em !important;
            word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }
            md-icon { letter-spacing: normal !important; }`,
        });
        await expectNoSidewaysScroll(page);
      }
    });

    for (const path of ['./', './settings', './setup']) {
      test(`Tab brings every control of ${path} into view`, async ({ page, stub }) => {
        stub.sessions = { sessions: [session(1)], currentId: null, outsideEntries: 0 };
        await open(page, path);
        const seen = new Set<string>();
        for (;;) {
          await page.keyboard.press('Tab');
          const stop = await focusedControl(page);
          // Past the last control, or back at the first one.
          if (stop === null || seen.has(stop.id)) break;
          seen.add(stop.id);
          expect(stop.visible, stop.id).toBeGreaterThanOrEqual(0.5);
        }
        // More than the links of the navigation.
        expect(seen.size).toBeGreaterThan(5);
      });
    }

    test('a dialog can be filled in and closed', async ({ page }) => {
      await open(page);
      await page.getByRole('button', { name: 'Add marker' }).click();
      const label = page.getByRole('textbox', { name: 'Label' });
      await label.fill('step 1');
      await expect(label).toBeInViewport({ ratio: 0.8 });
      await page.getByRole('button', { name: 'Cancel' }).click();
      await expect(label).toBeHidden();
    });
  });
}
