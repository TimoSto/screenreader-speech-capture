// The workflows of the W3C page "WCAG 2 Overview", from an NVDA audit of the dossier
// examples/dossier/apps/w3c-wai. The live site: the tests read and follow links, they submit nothing.
// Its text, dates and languages change now and then, so they assert names and structure, not prose.
import { test, expect } from '@screenreader-speech-capture/client/playwright';
import { ANNOUNCEMENT, openPage, STATE } from './screen-reader-fixtures.js';

const overviewUrl = 'https://www.w3.org/WAI/standards-guidelines/wcag/';
const overviewTitle = /WCAG 2 Overview/;

// Written from an NVDA run: JAWS has no key for any link and reads differently.
test.skip(({ screenReader: { keys } }) => keys.name !== 'nvda', 'recorded with NVDA only');
// A live page, read with pauses after every load: more than the default 30 seconds.
test.describe.configure({ timeout: 120_000 });

test('a developer finds when WCAG 2.2 was published through Page Contents', async ({
  page,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await openPage({ page, speech, recordKeys, keys }, overviewUrl, overviewTitle);

  // "Page Contents" is the name of a navigation landmark, not a heading.
  await walkTo(keys.nextLandmark, { words: 'Page Contents' });
  // The contents list starts with the first section after the summary.
  const first = await recordKeys('Down');
  expect(first).toSay({ words: 'Introduction' });

  // Tab, not the arrow keys: from the list bullet, Enter did nothing in the audit.
  await walkTo('Tab', { words: 'WCAG 2.0, 2.1, 2.2' });
  const jumped = await recordKeys('Enter', ANNOUNCEMENT);
  expect(jumped).toSay({ words: 'WCAG 2.0, 2.1, 2.2' });
  await expect(page).toHaveURL(/#/);
  await expect(
    page.getByRole('heading', { level: 2, name: 'WCAG 2.0, 2.1, 2.2' }),
  ).toBeInViewport();

  // Reading goes on from the section: the versions come after its first paragraph, whose number of
  // lines depends on the window's width, and far before the walk's 20 presses would be used up
  // from the top. The date is content: its shape, not its value.
  const version = await walkTo('Down', /WCAG 2\.2\b.*\b\d{1,2} \w+ \d{4}/);
  expect(version).toSay({ words: 'WCAG 2.2' });
});

test('a reader switches to French, notices the change and finds the way back', async ({
  page,
  screenReader: { speech, recordKeys, recordNavigation, pressKeys, walkTo, keys },
}) => {
  await openPage({ page, speech, recordKeys, keys }, overviewUrl, overviewTitle);

  await walkTo('Tab', { words: 'Français' });
  // The same link is in the sidebar's language box too; the top bar's comes first.
  await expect(page.getByRole('link', { name: 'Français' }).first()).toBeFocused();

  // `.` for the apostrophe, which the page may write as ’ or '.
  const french = await recordNavigation(() => pressKeys('Enter'));
  expect(french).toSay(/Règles pour l.accessibilité des contenus Web/);
  await expect(page).toHaveTitle(/^Règles pour l.accessibilité des contenus Web/);

  await recordKeys(keys.stopSpeech, { firstWithin: 3000, quietFor: 3000 });
  await recordKeys(keys.top);
  // The screen reader names the language where the page marks it: the reader notices at once.
  const heading = await walkTo(keys.nextHeadingAt(1), /Règles pour/, { max: 1 });
  expect(heading).toSay(STATE.french);
  await expect(page.locator('html')).toHaveAttribute('lang', /^fr\b/);
  // The notice above the text says that volunteers translated it.
  await walkTo('Down', { words: 'traduction' });

  await recordKeys(keys.top);
  await walkTo('Tab', { words: 'English' });
  const english = await recordNavigation(() => pressKeys('Enter'));
  expect(english).toSay({ words: 'WCAG 2 Overview' });
  await expect(page).toHaveTitle(/^WCAG 2 Overview/);
});

test("someone hides the options, can't reach the hidden links, and shows them again", async ({
  page,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  // The page keeps the choice in the browser; each test starts with an empty one, options shown.
  await openPage({ page, speech, recordKeys, keys }, overviewUrl, overviewTitle);
  const toggle = page.locator('#showoptions');

  // Only the name here: on some loads NVDA read the state before the page's script had set it.
  await walkTo('Tab', { words: 'Hide Options' });
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');

  const hidden = await recordKeys('Enter', ANNOUNCEMENT);
  expect(hidden).toSay(STATE.collapsed);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
  const offer = await recordKeys(keys.readFocus);
  expect(offer).toSay({ words: 'Show Customization, Languages, Translations' });

  // The links in between are hidden: one control back is the first of the page.
  const before = await recordKeys('Shift+Tab');
  expect(before).toSay({ words: 'Skip to Content' });
  await expect(page.getByRole('link', { name: 'Skip to Content' })).toBeFocused();

  const back = await recordKeys('Tab');
  expect(back).toSay({ words: 'Show Customization' });
  const shown = await recordKeys('Enter', ANNOUNCEMENT);
  expect(shown).toSay(STATE.expanded);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toBeFocused();
  const again = await recordKeys(keys.readFocus);
  expect(again).toSay({ words: 'Hide Options' });

  const last = await recordKeys('Shift+Tab');
  expect(last).toSay({ words: 'All Translations' });
  await expect(page.getByRole('link', { name: 'All Translations' }).first()).toBeFocused();
});

test("the options button's icon is not read with its name", async ({
  page,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await openPage({ page, speech, recordKeys, keys }, overviewUrl, overviewTitle);
  const toggle = page.locator('#showoptions');

  const hide = await walkTo('Tab', { words: 'Hide Options' });
  await recordKeys('Enter', ANNOUNCEMENT);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const show = await recordKeys(keys.readFocus);
  // Show the options again, as the page found them.
  await recordKeys('Enter', ANNOUNCEMENT);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');

  // Known bug, accepted in the audit: the icon's generated text has no empty alternative, so NVDA
  // reads "–" after "Hide Options" and "plus" after the other label (NVDA, English speech).
  // Reported: https://github.com/w3c/wai-website/issues/2632
  test.fail(true, 'the decorative icon is read with the button name');
  expect(hide).not.toSay(/hide options\s*[–-]/);
  expect(show).not.toSay(/translations\s*plus\b/);
});
