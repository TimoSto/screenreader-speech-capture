// The navigation rail and the Setup tabs: choosing a page by keyboard, and the browser's history.
// The pages' own structure is in `<page>/structure.spec.ts`.
import type { Locator, Page } from '@playwright/test';
import type { ScreenReader } from '@screenreader-speech-capture/client/playwright';
import { expect, openAndListen, test } from '../harness/fixtures.js';
import { inOtherMode, notAsserted } from '../harness/keys.js';
import { STATE } from '../harness/page-structure.js';
import { railLink, setupTab } from '../harness/shell.js';
import { pageKeys } from '../harness/page-keys.js';

type Recording = { text: string; entries: readonly { text: string }[] };

/**
 * The title of a page as its own utterance, which the screen reader says when the page changes:
 * between its parts the "·", which it may leave out or name.
 */
const title = (name: string) =>
  expect.stringMatching(new RegExp(`^${name}\\W+Screenreader Speech Capture`));

const said = (recording: Recording) => recording.entries.map((entry) => entry.text.trim());

/** That `link` has the focus and is the current page, or isn't. */
async function isFocused(link: Locator, current: boolean) {
  await expect(link, 'has the focus').toBeFocused();
  if (current) await expect(link, 'is the current page').toHaveAttribute('aria-current', 'page');
  else await expect(link, 'is not the current page').not.toHaveAttribute('aria-current');
}

/** What the press to a link says: its name, and the state it has. */
function saysLink(recording: Recording, name: string, current: boolean) {
  expect(recording, name).toSay({ words: name });
  if (current) expect(recording, `${name}: current`).toSay(STATE.current);
  else expect(recording, `${name}: not current`).not.toSay(STATE.current);
}

/** A press of `key` on a link that opens the page `name`: its title is said, the focus stays. */
async function opens(
  page: Page,
  recordKeys: ScreenReader['recordKeys'],
  key: string,
  link: Locator,
  name: string,
) {
  const opened = await recordKeys(key);
  await expect(page).toHaveTitle(`${name} · Screenreader Speech Capture`);
  expect(said(opened), `${key} announces the new page`).toContainEqual(title(name));
  await isFocused(link, true);
}

test("the rail's links say their name and which one is current; arrow keys move between them", async ({
  page,
  screenReader: { speech, recordKeys, expectWalk, keys },
}) => {
  await openAndListen(page, speech, './');
  // As `saysLink` checks a press outside a walk.
  const link = (name: string, current = false) => ({
    say: [{ words: name }, ...(current ? [STATE.current] : [])],
    sayNot: current ? [] : [STATE.current],
    label: name,
    check: () => isFocused(railLink(page, name), current),
  });

  // From the link of the page shown, which a script focuses: NVDA says it like a Tab. JAWS doesn't
  // say a current link then (docs/usage/nvda-and-jaws.md), so it gets there by Tab.
  if (keys.name === 'jaws') {
    await recordKeys(keys.top);
    saysLink(await recordKeys(pageKeys.tab), 'Monitor', true);
    await isFocused(railLink(page, 'Monitor'), true);
  } else {
    saysLink(await speech.record(() => railLink(page, 'Monitor').focus()), 'Monitor', true);
  }

  // JAWS keeps the arrow keys too, and has no key for the other mode.
  if (keys.name === 'jaws') {
    notAsserted(keys, 'the arrow keys between the links');
    return;
  }
  // The page moves the focus with the arrow keys; in browse mode NVDA keeps them for itself, so they
  // reach the page in focus mode. The mode switch says nothing that can be checked (a sound).
  await inOtherMode(recordKeys, keys, async () => {
    await expectWalk(pageKeys.down, [link('Settings'), link('Setup')]);
    // At the end the focus stays: no wrapping, and the page doesn't scroll.
    await recordKeys(pageKeys.down);
    await isFocused(railLink(page, 'Setup'), false);
    await expectWalk(pageKeys.up, [link('Settings'), link('Monitor', true)]);
    await recordKeys(pageKeys.up);
    await isFocused(railLink(page, 'Monitor'), true);
  });
});

test('Enter and Space open a page: the new title is announced, the focus stays on the link', async ({
  page,
  screenReader: { speech, recordKeys, keys },
}) => {
  await openAndListen(page, speech, './');

  // In browse mode, where NVDA activates the link itself.
  await speech.record(() => railLink(page, 'Settings').focus());
  await opens(page, recordKeys, pageKeys.enter, railLink(page, 'Settings'), 'Settings');
  await speech.record(() => railLink(page, 'Setup').focus());
  await opens(page, recordKeys, pageKeys.space, railLink(page, 'Setup'), 'Setup');

  if (keys.name === 'jaws') {
    notAsserted(keys, 'Enter and Space on a link in focus mode');
    return;
  }
  // In focus mode the keys reach the page: Space is the rail's own.
  await inOtherMode(recordKeys, keys, async () => {
    await speech.record(() => railLink(page, 'Monitor').focus());
    await opens(page, recordKeys, pageKeys.enter, railLink(page, 'Monitor'), 'Monitor');
    await speech.record(() => railLink(page, 'Settings').focus());
    await opens(page, recordKeys, pageKeys.space, railLink(page, 'Settings'), 'Settings');
  });
});

test('the link of the page already shown says "current page", every time, and stays', async ({
  page,
  screenReader: { speech, recordKeys },
}) => {
  await openAndListen(page, speech, 'settings');
  const link = railLink(page, 'Settings');
  const url = page.url();
  await speech.record(() => link.focus());

  for (const key of [pageKeys.enter, pageKeys.enter, pageKeys.space]) {
    const pressed = await recordKeys(key);
    // The rail's own words, every time: the page isn't loaded again, so its title isn't said.
    expect(said(pressed), key).toContainEqual('Settings, current page');
    expect(said(pressed), `${key}: no new page`).not.toContainEqual(title('Settings'));
    expect(page.url()).toBe(url);
    await isFocused(link, true);
  }
});

test('the Check and Instructions tabs say which is current and announce the new page', async ({
  page,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  // JAWS doesn't say a current link that a script focuses, nor "current page" when asked for the
  // focus (`Insert+Tab`): it hears both by Tab (docs/usage/nvda-and-jaws.md).
  const jaws = keys.name === 'jaws';
  await openAndListen(page, speech, 'setup');
  if (jaws) {
    await recordKeys(keys.top);
    saysLink(await walkTo(pageKeys.tab, { words: 'Check' }, { max: 5 }), 'Check', true);
    await isFocused(setupTab(page, 'Check'), true);
  } else {
    saysLink(await speech.record(() => setupTab(page, 'Check').focus()), 'Check', true);
  }
  saysLink(await recordKeys(pageKeys.tab), 'Instructions', false);

  await opens(
    page,
    recordKeys,
    pageKeys.enter,
    setupTab(page, 'Instructions'),
    'Setup instructions',
  );
  if (jaws) {
    // Leaving the tab and coming back; on the way, the other tab.
    saysLink(await recordKeys(pageKeys.shiftTab), 'Check', false);
    saysLink(await recordKeys(pageKeys.tab), 'Instructions', true);
  } else {
    saysLink(await recordKeys(keys.readFocus), 'Instructions', true);
  }

  // Back to the other tab from where the focus stayed.
  const back = await recordKeys(pageKeys.shiftTab);
  if (!jaws) saysLink(back, 'Check', false);
  await opens(page, recordKeys, pageKeys.enter, setupTab(page, 'Check'), 'Setup');
  if (jaws) {
    await recordKeys(pageKeys.shiftTab);
    saysLink(await recordKeys(pageKeys.tab), 'Check', true);
  } else {
    saysLink(await recordKeys(keys.readFocus), 'Check', true);
  }
});

test("the browser's back and forward announce the page", async ({
  page,
  screenReader: { speech, recordKeys },
}) => {
  await openAndListen(page, speech, './');
  await speech.record(() => railLink(page, 'Settings').focus());
  await opens(page, recordKeys, pageKeys.enter, railLink(page, 'Settings'), 'Settings');
  await speech.record(() => railLink(page, 'Setup').focus());
  await opens(page, recordKeys, pageKeys.enter, railLink(page, 'Setup'), 'Setup');

  for (const [key, name] of [
    [pageKeys.back, 'Settings'],
    [pageKeys.back, 'Monitor'],
    [pageKeys.forward, 'Settings'],
    [pageKeys.forward, 'Setup'],
  ] as const) {
    const moved = await recordKeys(key);
    await expect(page, key).toHaveTitle(`${name} · Screenreader Speech Capture`);
    expect(said(moved), `${key} to ${name}`).toContainEqual(title(name));
  }
});
