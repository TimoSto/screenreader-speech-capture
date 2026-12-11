// The Settings page's fields, saving and the changes that wait for a restart
// (docs/ROADMAP.md#m9-e2e-tests-, `settings/fields.spec.ts`). The settings are the bridge under
// test's. Its harness turns Playwright and MCP off with flags, so their checkboxes and a refusal
// are the stub's.
import type { Page } from '@playwright/test';
import type { NativeInputFixtures } from '@screenreader-speech-capture/client/playwright';
import { getConfig, updateConfig } from '../../ui/api.js';
import { expect, openAndListen, stubbedTest, test } from '../harness/fixtures.js';
import { nvda } from '../harness/nvda.js';
import { STATE } from '../harness/page-structure.js';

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
type Keys = Pick<NativeInputFixtures, 'recordKeys' | 'walkKeys'>;

/** From the top, `Tab` until `until` is said; returns that `Tab`. */
async function tabTo({ recordKeys, walkKeys }: Keys, until: RegExp, max = 12) {
  await recordKeys(nvda.top);
  const tabs = await walkKeys(nvda.tab, { until, max });
  return tabs.at(-1)!;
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
    const steps = await walkKeys(nvda.nextField, { until: { words: name }, max: 4 });
    const said = [...(value === null ? [] : [value]), help].map((words) => ({ words }));
    expect(steps.at(-1)!, name).toSay(said);
  }

  // Focus mode: Tab, with the Save and Revert buttons between the sections.
  await recordKeys(nvda.top);
  for (const { name, value, help } of fields) {
    const steps = await walkKeys(nvda.tab, { until: { words: name }, max: 6 });
    const said = [...(value === null ? [] : [value]), help].map((words) => ({ words }));
    expect(steps.at(-1)!, name).toSay(said);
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
    expect(browse.at(-1)!).toSay([{ words: 'not checked' }, { words: PLAYWRIGHT_HELP }]);

    const focused = await tabTo({ recordKeys, walkKeys }, /\bPlaywright server\b/i);
    expect(focused).toSay([{ words: 'not checked' }, { words: PLAYWRIGHT_HELP }]);
    await expect(checkbox).toBeFocused();

    const checked = await recordKeys(nvda.space);
    expect(checked).toSay(STATE.checked);
    await expect(checkbox).toBeChecked();
    const unchecked = await recordKeys(nvda.space);
    expect(unchecked).toSay({ words: 'not checked' });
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
  expect(opened).toSay([{ words: 'windows-1252 (Western European)' }, /\b4 of 15\b/]);
  await expect(encoding).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('option', { name: 'windows-1253 (Greek)' })).toBeVisible();

  const next = await recordKeys(nvda.down);
  expect(next).toSay({ words: 'windows-1253 (Greek)' });
  const chosen = await recordKeys(nvda.enter, { quietFor: 1500 });
  expect(chosen).toSay({ words: 'windows-1253 (Greek)' });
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
  expect(save).toSay([{ words: 'Save speech capture settings' }, STATE.unavailable]);
  const revert = await recordKeys(nvda.tab);
  expect(revert).toSay([{ words: 'Revert speech capture settings' }, STATE.unavailable]);

  // Changed through the browser, which focuses the field: typing isn't what is tested.
  await speech.record(() => bufferField(page).fill('500'));
  const available = await recordKeys(nvda.tab);
  expect(available).toSay({ words: 'Save speech capture settings' });
  expect(available).not.toSay(STATE.unavailable);
  const again = await recordKeys(nvda.tab);
  expect(again).toSay({ words: 'Revert speech capture settings' });
  expect(again).not.toSay(STATE.unavailable);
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
  expect(first).toSay({ words: SAVED_RESTART });
  await expect(button(page, 'Save speech capture settings')).toBeFocused();
  expect((await getConfig(bridge)).buffer.maxEntries).toBe(10_000);

  // With Enter in the field: back to the value in use, which needs no restart.
  await recordKeys(nvda.shiftTab);
  await speech.record(() => size.fill('10000'));
  const second = await recordKeys(nvda.enter, { quietFor: 1500 });
  expect(second).toSay(/\bSaved\.?(?!\s*Restart)/i);
  expect(second).not.toSay({ words: 'Restart the bridge' });
  await expect(size).toBeFocused();

  // Once more: said again, though it is the same message.
  await speech.record(() => size.fill('500'));
  const third = await recordKeys(nvda.enter, { quietFor: 1500 });
  expect(third).toSay({ words: SAVED_RESTART });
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
  expect(refused).toSay([{ words: 'Speech buffer size' }, INVALID, WHOLE_NUMBER]);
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
    expect(refused).toSay([
      { words: 'Speech buffer size: too large for this VM.' },
      { words: 'Nothing was saved.' },
    ]);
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
  expect(focused).toSay([
    { words: '500' },
    { words: 'Restart pending, in use: 10000.' },
    { words: BUFFER_HELP },
  ]);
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
  expect(read).toSay([
    /Speech buffer size:\s+10000\s+(?:→|right arrow)?\s*500/,
    /Log level:\s+info\s+(?:→|right arrow)?\s*debug/,
    { words: 'Restarting the bridge empties the recorded speech and sessions.' },
  ]);

  // Without a restart: the answer is said, and the focus stays on the button. The arrows left
  // NVDA's cursor on it, so Enter activates it.
  const check = page.getByRole('button', { name: 'Check again' });
  const still = await recordKeys(nvda.enter, { quietFor: 1500 });
  expect(still).toSay({ words: 'Checked: 2 changes wait for a restart.' });
  await expect(check).toBeFocused();

  // After the restart the box goes away with its button: the focus goes to the answer.
  await restartBridge();
  const done = await recordKeys(nvda.enter, { quietFor: 1500 });
  expect(done).toSay({ words: 'No changes wait for a restart.' });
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
  expect(read).toSayInOrder([
    { words: 'TCP port' },
    { words: '0' },
    { words: 'Set by' },
    '--tcp-port',
  ]);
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
  const light = await recordKeys(nvda.tab);
  expect(light).toSay([{ words: 'Color theme' }, { words: 'Light' }, STATE.checked]);
  expect(light).toSay({ words: 'Default light scheme' }, { times: 1 });

  // Radio buttons take the arrows in focus mode: the next one is checked.
  const dark = await recordKeys(nvda.down);
  expect(dark).toSay([{ words: 'Dark' }, STATE.checked]);
  expect(dark).toSay({ words: 'Default dark scheme' }, { times: 1 });
  await expect(page.getByRole('radio', { name: /^Dark Default/ })).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

stubbedTest(
  'unreadable settings are announced, and Try again shows them',
  async ({ page, speech, stub, recordKeys, walkKeys }) => {
    stub.down();
    const loaded = await openAndListen(page, speech, `./${PATH}`);
    expect(loaded).toSay({ words: "The bridge is not reachable, so its settings can't be read." });

    await tabTo({ recordKeys, walkKeys }, /\bTry again\b/i);
    stub.up();
    const shown = await recordKeys(nvda.enter, { quietFor: 2000 });
    await expect(bufferField(page)).toHaveValue('10000');
    // The button went away: the first section's heading has the focus and says so.
    expect(shown).toSay({ words: 'Speech capture' });
    await expect(page.getByRole('heading', { level: 2, name: 'Speech capture' })).toBeFocused();
  },
);
