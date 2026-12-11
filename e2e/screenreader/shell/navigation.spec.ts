// The navigation rail and the Setup tabs: choosing a page by keyboard, and the browser's history.
// The pages' own structure is in `<page>/structure.spec.ts`.
import type { Locator, Page } from '@playwright/test';
import type { RecordKeys } from '@screenreader-speech-capture/client/playwright';
import { expect, openAndListen, test } from '../harness/fixtures.js';
import { nvda } from '../harness/nvda.js';
import { STATE } from '../harness/page-structure.js';

type Recording = { text: string; entries: readonly { text: string }[] };

const rail = (page: Page, name: string): Locator =>
  page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name, exact: true });
const tab = (page: Page, name: string): Locator =>
  page.getByRole('navigation', { name: 'Setup' }).getByRole('link', { name, exact: true });

/**
 * The title of a page as its own utterance, which the screen reader says when the page changes:
 * between its parts the "·", which it may leave out or name.
 */
const title = (name: string) => expect.stringMatching(new RegExp(`^${name}\\W+Speech Capture`));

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
async function opens(page: Page, recordKeys: RecordKeys, key: string, link: Locator, name: string) {
  const opened = await recordKeys(key);
  await expect(page).toHaveTitle(`${name} · Speech Capture`);
  expect(said(opened), `${key} announces the new page`).toContainEqual(title(name));
  await isFocused(link, true);
}

test("the rail's links say their name and which one is current; arrow keys move between them", async ({
  page,
  speech,
  recordKeys,
  expectWalk,
}) => {
  await openAndListen(page, speech, './');
  const link = (name: string, current = false) => ({
    say: null,
    label: name,
    check: async (step: Recording) => {
      saysLink(step, name, current);
      await isFocused(rail(page, name), current);
    },
  });

  // From the link of the page shown, which a script focuses: the screen reader says it like a Tab.
  const first = await speech.record(() => rail(page, 'Monitor').focus());
  saysLink(first, 'Monitor', true);

  // The page moves the focus with the arrow keys; in browse mode NVDA keeps them for itself, so they
  // reach the page in focus mode. The mode switch says nothing that can be checked (a sound).
  await recordKeys(nvda.toggleMode);
  try {
    await expectWalk(nvda.down, [link('Settings'), link('Setup')]);
    // At the end the focus stays: no wrapping, and the page doesn't scroll.
    await recordKeys(nvda.down);
    await isFocused(rail(page, 'Setup'), false);
    await expectWalk(nvda.up, [link('Settings'), link('Monitor', true)]);
    await recordKeys(nvda.up);
    await isFocused(rail(page, 'Monitor'), true);
  } finally {
    await recordKeys(nvda.toggleMode);
  }
});

test('Enter and Space open a page: the new title is announced, the focus stays on the link', async ({
  page,
  speech,
  recordKeys,
}) => {
  await openAndListen(page, speech, './');

  // In browse mode, where NVDA activates the link itself.
  await speech.record(() => rail(page, 'Settings').focus());
  await opens(page, recordKeys, nvda.enter, rail(page, 'Settings'), 'Settings');
  await speech.record(() => rail(page, 'Setup').focus());
  await opens(page, recordKeys, nvda.space, rail(page, 'Setup'), 'Setup');

  // In focus mode the keys reach the page: Space is the rail's own.
  await recordKeys(nvda.toggleMode);
  try {
    await speech.record(() => rail(page, 'Monitor').focus());
    await opens(page, recordKeys, nvda.enter, rail(page, 'Monitor'), 'Monitor');
    await speech.record(() => rail(page, 'Settings').focus());
    await opens(page, recordKeys, nvda.space, rail(page, 'Settings'), 'Settings');
  } finally {
    await recordKeys(nvda.toggleMode);
  }
});

test('the link of the page already shown says "current page", every time, and stays', async ({
  page,
  speech,
  recordKeys,
}) => {
  await openAndListen(page, speech, 'settings');
  const link = rail(page, 'Settings');
  const url = page.url();
  await speech.record(() => link.focus());

  for (const key of [nvda.enter, nvda.enter, nvda.space]) {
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
  speech,
  recordKeys,
}) => {
  await openAndListen(page, speech, 'setup');
  saysLink(await speech.record(() => tab(page, 'Check').focus()), 'Check', true);
  saysLink(await recordKeys(nvda.tab), 'Instructions', false);

  await opens(page, recordKeys, nvda.enter, tab(page, 'Instructions'), 'Setup instructions');
  saysLink(await recordKeys(nvda.readFocus), 'Instructions', true);

  // Back to the other tab from where the focus stayed.
  saysLink(await recordKeys(nvda.shiftTab), 'Check', false);
  await opens(page, recordKeys, nvda.enter, tab(page, 'Check'), 'Setup');
  saysLink(await recordKeys(nvda.readFocus), 'Check', true);
});

test("the browser's back and forward announce the page", async ({ page, speech, recordKeys }) => {
  await openAndListen(page, speech, './');
  await speech.record(() => rail(page, 'Settings').focus());
  await opens(page, recordKeys, nvda.enter, rail(page, 'Settings'), 'Settings');
  await speech.record(() => rail(page, 'Setup').focus());
  await opens(page, recordKeys, nvda.enter, rail(page, 'Setup'), 'Setup');

  for (const [key, name] of [
    [nvda.back, 'Settings'],
    [nvda.back, 'Monitor'],
    [nvda.forward, 'Settings'],
    [nvda.forward, 'Setup'],
  ] as const) {
    const moved = await recordKeys(key);
    await expect(page, key).toHaveTitle(`${name} · Speech Capture`);
    expect(said(moved), `${key} to ${name}`).toContainEqual(title(name));
  }
});
