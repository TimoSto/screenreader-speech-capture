// The Settings page's fields, saving and the changes that wait for a restart
// (docs/ROADMAP.md#m9-e2e-tests-, `settings/fields.spec.ts`). The settings are the bridge under
// test's. Its harness turns Playwright and MCP off with flags, so their checkboxes and a refusal
// are the stub's.
import type { Page } from '@playwright/test';
import { getConfig, updateConfig } from '../../ui/api.js';
import { expect, openAndListen, stubbedTest, test } from '../harness/fixtures.js';
import { nvda } from '../harness/nvda.js';
import { STATE } from '../harness/page-structure.js';

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `text` as words of its own, with any whitespace between them. */
const words = (text: string): RegExp =>
  new RegExp(
    `(?<![\\w-])${text.trim().split(/\s+/).map(escapeRegExp).join('\\s+')}(?![\\w-])`,
    'i',
  );

/** How often `text` is said in `said`, as words of its own. */
const times = (said: string, text: string) =>
  said.match(new RegExp(words(text).source, 'gi'))?.length ?? 0;

// NVDA's word for a field whose value is refused (default settings, recorded on the VM).
const INVALID = /\binvalid entry\b/i;

const ENCODING_HELP = 'The code page the socket voice sends';
const BUFFER_HELP = 'How many speech entries the bridge keeps; then the oldest are dropped.';
const LOG_HELP = 'How much the bridge writes to its log.';
const VERSION_HELP = 'The exact version of the Playwright server';
const PLAYWRIGHT_HELP = 'Tests connect to it to drive a browser on the VM.';
const SAVED_RESTART = 'Saved. Restart the bridge to apply.';
const WHOLE_NUMBER = /Enter a whole number from \d+ to \d+/i;

const PATH = 'settings';

const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const select = (page: Page, name: string) => page.getByRole('combobox', { name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const bufferField = (page: Page) => field(page, 'Speech buffer size');

/** The fixtures that press keys. */
interface Keys {
  readonly recordKeys: (
    keys: string,
    options?: { quietFor?: number; firstWithin?: number },
  ) => Promise<{ text: string }>;
  readonly walkKeys: (
    keys: string,
    options: { until: RegExp; max: number },
  ) => Promise<{ text: string }[]>;
}

/** From the top, `Tab` until `until` is said; returns what that `Tab` said. */
async function tabTo({ recordKeys, walkKeys }: Keys, until: RegExp, max = 12): Promise<string> {
  await recordKeys(nvda.top);
  const tabs = await walkKeys(nvda.tab, { until, max });
  return tabs.at(-1)!.text;
}

test('every field says its label, value and help, in browse mode and in focus mode', async ({
  page,
  speech,
  recordKeys,
  walkKeys,
}) => {
  await openAndListen(page, speech, PATH);
  const fields = [
    { name: 'Text encoding', value: 'windows-1252 (Western European)', help: ENCODING_HELP },
    { name: 'Speech buffer size', value: '10000', help: BUFFER_HELP },
    { name: 'Playwright version', value: null, help: VERSION_HELP },
    { name: 'Log level', value: 'info (normal operation)', help: LOG_HELP },
  ];

  // Browse mode: the field key, from the top. It stops at the buttons too.
  await recordKeys(nvda.top);
  for (const { name, value, help } of fields) {
    const steps = await walkKeys(nvda.nextField, { until: words(name), max: 4 });
    const step = steps.at(-1)!.text;
    if (value !== null) expect(step, `${name}: value`).toMatch(words(value));
    expect(step, `${name}: help`).toMatch(words(help));
  }

  // Focus mode: Tab, with the Save and Revert buttons between the sections.
  await recordKeys(nvda.top);
  for (const { name, value, help } of fields) {
    const steps = await walkKeys(nvda.tab, { until: words(name), max: 6 });
    const step = steps.at(-1)!.text;
    if (value !== null) expect(step, `${name}: value`).toMatch(words(value));
    expect(step, `${name}: help`).toMatch(words(help));
  }
});

stubbedTest(
  'a checkbox says its label, state and help, and its change',
  async ({ page, speech, recordKeys, walkKeys }) => {
    // The stub's bridge has Playwright off, and no flag that sets it.
    await openAndListen(page, speech, `./${PATH}`);
    const checkbox = page.getByRole('checkbox', { name: 'Playwright server' });
    await expect(checkbox).not.toBeChecked();

    await recordKeys(nvda.top);
    const browse = await walkKeys(nvda.nextField, { until: /\bPlaywright server\b/i, max: 8 });
    expect(browse.at(-1)!.text).toMatch(/\bnot checked\b/i);
    expect(browse.at(-1)!.text).toMatch(words(PLAYWRIGHT_HELP));

    const focused = await tabTo({ recordKeys, walkKeys }, /\bPlaywright server\b/i);
    expect(focused).toMatch(/\bnot checked\b/i);
    expect(focused).toMatch(words(PLAYWRIGHT_HELP));
    await expect(checkbox).toBeFocused();

    const checked = await recordKeys(nvda.space);
    expect(checked.text).toMatch(STATE.checked);
    await expect(checkbox).toBeChecked();
    const unchecked = await recordKeys(nvda.space);
    expect(unchecked.text).toMatch(/\bnot checked\b/i);
    await expect(checkbox).not.toBeChecked();
  },
);

test('a list opens, reads its options and takes a choice with the keyboard', async ({
  page,
  speech,
  recordKeys,
  walkKeys,
}) => {
  await openAndListen(page, speech, PATH);
  const encoding = select(page, 'Text encoding');
  await tabTo({ recordKeys, walkKeys }, /\bText encoding\b/i);
  await expect(encoding).toBeFocused();

  // Tab to a combobox switches NVDA to focus mode, so the keys reach the list. NVDA says the list
  // and its selected option with its position, not "expanded" (recorded on the VM).
  const opened = await recordKeys(nvda.enter);
  expect(opened.text).toMatch(words('windows-1252 (Western European)'));
  expect(opened.text).toMatch(/\b4 of 15\b/);
  await expect(encoding).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('option', { name: 'windows-1253 (Greek)' })).toBeVisible();

  const next = await recordKeys(nvda.down);
  expect(next.text).toMatch(words('windows-1253 (Greek)'));
  const chosen = await recordKeys(nvda.enter, { quietFor: 1500 });
  expect(chosen.text).toMatch(words('windows-1253 (Greek)'));
  await expect(encoding).toContainText('windows-1253 (Greek)');
  await expect(encoding).toBeFocused();
});

test('Save and Revert say their section, and that they are unavailable until something changed', async ({
  page,
  speech,
  recordKeys,
  walkKeys,
}) => {
  await openAndListen(page, speech, PATH);
  await tabTo({ recordKeys, walkKeys }, /\bSpeech buffer size\b/i);

  const save = await recordKeys(nvda.tab);
  expect(save.text).toMatch(words('Save speech capture settings'));
  expect(save.text).toMatch(STATE.unavailable);
  const revert = await recordKeys(nvda.tab);
  expect(revert.text).toMatch(words('Revert speech capture settings'));
  expect(revert.text).toMatch(STATE.unavailable);

  // Changed through the browser, which focuses the field: typing isn't what is tested.
  await speech.record(() => bufferField(page).fill('500'));
  const available = await recordKeys(nvda.tab);
  expect(available.text).toMatch(words('Save speech capture settings'));
  expect(available.text).not.toMatch(STATE.unavailable);
  const again = await recordKeys(nvda.tab);
  expect(again.text).toMatch(words('Revert speech capture settings'));
  expect(again.text).not.toMatch(STATE.unavailable);
});

test('a save announces Saved, with the restart note when one is needed, every time; the focus stays', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  await openAndListen(page, speech, PATH);
  await tabTo({ recordKeys, walkKeys }, /\bSpeech buffer size\b/i);
  const size = bufferField(page);

  // With the button: the new value waits for a restart.
  await speech.record(() => size.fill('500'));
  await recordKeys(nvda.tab);
  const first = await recordKeys(nvda.enter, { quietFor: 1500 });
  expect(first.text).toMatch(words(SAVED_RESTART));
  await expect(button(page, 'Save speech capture settings')).toBeFocused();
  expect((await getConfig(bridge)).buffer.maxEntries).toBe(10_000);

  // With Enter in the field: back to the value in use, which needs no restart.
  await recordKeys(nvda.shiftTab);
  await speech.record(() => size.fill('10000'));
  const second = await recordKeys(nvda.enter, { quietFor: 1500 });
  expect(second.text).toMatch(/\bSaved\.?(?!\s*Restart)/i);
  expect(second.text).not.toMatch(words('Restart the bridge'));
  await expect(size).toBeFocused();

  // Once more: said again, though it is the same message.
  await speech.record(() => size.fill('500'));
  const third = await recordKeys(nvda.enter, { quietFor: 1500 });
  expect(third.text).toMatch(words(SAVED_RESTART));
  await expect(size).toBeFocused();
});

test('an invalid value moves the focus to its field, which says invalid and why', async ({
  page,
  speech,
  recordKeys,
  walkKeys,
}) => {
  await openAndListen(page, speech, PATH);
  await tabTo({ recordKeys, walkKeys }, /\bSpeech buffer size\b/i);
  await speech.record(() => bufferField(page).fill('lots'));
  await recordKeys(nvda.tab);
  await expect(button(page, 'Save speech capture settings')).toBeFocused();

  const refused = await recordKeys(nvda.enter, { quietFor: 1500 });
  await expect(bufferField(page)).toBeFocused();
  expect(refused.text).toMatch(words('Speech buffer size'));
  expect(refused.text).toMatch(INVALID);
  expect(refused.text).toMatch(WHOLE_NUMBER);
});

stubbedTest(
  'a refusal of the bridge is heard, at the field it names',
  async ({ page, speech, stub, recordKeys, walkKeys }) => {
    stub.refuse('PUT /config', 'INVALID_REQUEST', 'buffer.maxEntries: too large for this VM', {
      field: 'buffer.maxEntries',
    });
    await openAndListen(page, speech, `./${PATH}`);
    await tabTo({ recordKeys, walkKeys }, /\bSpeech buffer size\b/i);
    await speech.record(() => bufferField(page).fill('500'));

    const refused = await recordKeys(nvda.enter, { quietFor: 1500 });
    expect(refused.text).toMatch(words('Speech buffer size: too large for this VM.'));
    expect(refused.text).toMatch(words('Nothing was saved.'));
    await expect(bufferField(page)).toBeFocused();
    await expect(bufferField(page)).toHaveValue('500');
  },
);

test('a setting waiting for a restart says Restart pending and the value in use', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  await updateConfig(bridge, { buffer: { maxEntries: 500 } });
  await openAndListen(page, speech, PATH);

  const focused = await tabTo({ recordKeys, walkKeys }, /\bSpeech buffer size\b/i);
  expect(focused).toMatch(words('500'));
  expect(focused).toMatch(words('Restart pending, in use: 10000.'));
  expect(focused).toMatch(words(BUFFER_HELP));
});

test('the box of pending changes is found by its heading and lists each change; Check again announces the result', async ({
  page,
  speech,
  bridge,
  restartBridge,
  recordKeys,
  walkKeys,
}) => {
  await updateConfig(bridge, { buffer: { maxEntries: 500 }, log: { level: 'debug' } });
  await openAndListen(page, speech, PATH);

  // The heading key finds it first, before the sections; the arrows read its list.
  await recordKeys(nvda.top);
  await walkKeys(nvda.nextHeadingAt(2), { until: /\b2 changes wait for a restart\b/i, max: 1 });
  const read = await walkKeys(nvda.down, { until: /\bCheck again\b/i, max: 10 });
  const said = read.map((step) => step.text).join(' ');
  expect(said).toMatch(/Speech buffer size:\s+10000\s+(?:→|right arrow)?\s*500/i);
  expect(said).toMatch(/Log level:\s+info\s+(?:→|right arrow)?\s*debug/i);
  expect(said).toMatch(words('Restarting the bridge empties the recorded speech and sessions.'));

  // Without a restart: the answer is said, and the focus stays on the button. The arrows left
  // NVDA's cursor on it, so Enter activates it.
  const check = page.getByRole('button', { name: 'Check again' });
  const still = await recordKeys(nvda.enter, { quietFor: 1500 });
  expect(still.text).toMatch(words('Checked: 2 changes wait for a restart.'));
  await expect(check).toBeFocused();

  // After the restart the box goes away with its button: the focus goes to the answer.
  await restartBridge();
  const done = await recordKeys(nvda.enter, { quietFor: 1500 });
  expect(done.text).toMatch(words('No changes wait for a restart.'));
  await expect(page.getByRole('status').filter({ hasText: 'No changes wait' })).toBeFocused();
  await expect(check).toHaveCount(0);
});

test('a setting set by a flag is read as label, value and what sets it', async ({
  page,
  speech,
  recordKeys,
  walkKeys,
}) => {
  await openAndListen(page, speech, PATH);
  // The harness starts the bridge under test with `--tcp-port 0`.
  await recordKeys(nvda.top);
  await walkKeys(nvda.nextHeadingAt(2), { until: /\bSpeech capture\b/i, max: 2 });
  const read = await walkKeys(nvda.down, {
    until: /\bChange it where the bridge is started\b/i,
    max: 6,
  });
  const said = read.map((step) => step.text).join(' ');
  expect(said).toMatch(words('TCP port'));
  expect(said).toMatch(/\bTCP port\b[\s\S]*\b0\b[\s\S]*\bSet by\b[\s\S]*--tcp-port\b/i);
  await expect(page.getByRole('textbox', { name: 'TCP port' })).toHaveCount(0);
});

test('the color theme is a named group; each choice is read once with its description and changes with the arrows', async ({
  page,
  speech,
  recordKeys,
  walkKeys,
}) => {
  await openAndListen(page, speech, PATH);
  // The section's landmark, then Tab: the group is one stop, on the checked theme.
  await recordKeys(nvda.top);
  await walkKeys(nvda.nextLandmark, { until: /^Appearance\b/i, max: 8 });
  const light = (await recordKeys(nvda.tab)).text;
  expect(light).toMatch(words('Color theme'));
  expect(light).toMatch(words('Light'));
  expect(light).toMatch(words('Default light scheme'));
  expect(light).toMatch(STATE.checked);
  expect(times(light, 'Default light scheme')).toBe(1);

  // Radio buttons take the arrows in focus mode: the next one is checked.
  const dark = await recordKeys(nvda.down);
  expect(dark.text).toMatch(words('Dark'));
  expect(dark.text).toMatch(words('Default dark scheme'));
  expect(dark.text).toMatch(STATE.checked);
  expect(times(dark.text, 'Default dark scheme')).toBe(1);
  await expect(page.getByRole('radio', { name: /^Dark Default/ })).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

stubbedTest(
  'unreadable settings are announced, and Try again shows them',
  async ({ page, speech, stub, recordKeys, walkKeys }) => {
    stub.down();
    const loaded = await openAndListen(page, speech, `./${PATH}`);
    expect(loaded.text).toMatch(
      words("The bridge is not reachable, so its settings can't be read."),
    );

    await tabTo({ recordKeys, walkKeys }, /\bTry again\b/i);
    stub.up();
    const shown = await recordKeys(nvda.enter, { quietFor: 2000 });
    await expect(bufferField(page)).toHaveValue('10000');
    // The button went away: the first section's heading has the focus and says so.
    expect(shown.text).toMatch(words('Speech capture'));
    await expect(page.getByRole('heading', { level: 2, name: 'Speech capture' })).toBeFocused();
  },
);
