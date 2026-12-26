// The Settings page's fields, saving and the changes that wait for a restart
// (docs/ROADMAP.md#m9-e2e-tests-, `settings/fields.spec.ts`). The settings are the bridge under
// test's. Its harness turns Playwright off with a flag, so their checkboxes and a refusal
// are the stub's.
import { getConfig, updateConfig } from '../../ui/api.js';
import { expect, openAndListen, stubbedTest, test, openAndRead } from '../harness/fixtures.js';
import { notAsserted, tabTo } from '../harness/keys.js';
import { STATE } from '../harness/page-structure.js';
import { bufferField, select } from '../harness/settings.js';
import { button } from '../harness/ui.js';
import { spoken } from '../harness/patterns.js';
import { pageKeys } from '../harness/page-keys.js';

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

test('every field says its label, value and help, in browse mode and in focus mode', async ({
  page,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await openAndListen(page, speech, PATH);
  const fields = [
    { name: 'Text encoding', value: 'windows-1252 (Western European)', help: ENCODING_HELP },
    { name: 'Speech buffer size', value: '10000', help: BUFFER_HELP },
    { name: 'Playwright version', value: null, help: VERSION_HELP },
    { name: 'Log level', value: 'info (normal operation)', help: LOG_HELP },
  ];

  // Browse mode: the field key, from the top. It stops at the buttons too.
  await recordKeys(keys.top);
  for (const { name, value, help } of fields) {
    const field = await walkTo(keys.nextField, { words: name }, { max: 4 });
    const said = [...(value === null ? [] : [value]), help].map(spoken);
    expect(field, name).toSay(said);
  }

  // Focus mode: Tab, with the Save and Revert buttons between the sections.
  await recordKeys(keys.top);
  for (const { name, value, help } of fields) {
    const field = await walkTo(pageKeys.tab, { words: name });
    const said = [...(value === null ? [] : [value]), help].map(spoken);
    expect(field, name).toSay(said);
  }
});

stubbedTest(
  'a checkbox says its label, state and help, and its change',
  async ({ page, screenReader: { speech, recordKeys, walkTo, keys } }) => {
    // The stub's bridge has Playwright off, and no flag that sets it.
    await openAndListen(page, speech, `./${PATH}`);
    const checkbox = page.getByRole('checkbox', { name: 'Playwright server' });
    await expect(checkbox).not.toBeChecked();

    await recordKeys(keys.top);
    const browse = await walkTo(keys.nextField, { words: 'Playwright server' });
    expect(browse).toSay([{ words: 'not checked' }, { words: PLAYWRIGHT_HELP }]);

    const focused = await tabTo({ recordKeys, walkTo, keys }, { words: 'Playwright server' });
    expect(focused).toSay([{ words: 'not checked' }, { words: PLAYWRIGHT_HELP }]);
    await expect(checkbox).toBeFocused();

    const checked = await recordKeys(pageKeys.space);
    expect(checked).toSay(STATE.checked);
    await expect(checkbox).toBeChecked();
    const unchecked = await recordKeys(pageKeys.space);
    expect(unchecked).toSay({ words: 'not checked' });
    await expect(checkbox).not.toBeChecked();
  },
);

test('a list opens, reads its options and takes a choice with the keyboard', async ({
  page,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await openAndListen(page, speech, PATH);
  const encoding = select(page, 'Text encoding');
  await tabTo({ recordKeys, walkTo, keys }, { words: 'Text encoding' });
  await expect(encoding).toBeFocused();

  // Tab to a combobox switches NVDA to focus mode, so the keys reach the list. NVDA says the list
  // and its selected option with its position, not "expanded" (recorded on the VM).
  const opened = await recordKeys(pageKeys.enter);
  expect(opened).toSay([spoken('windows-1252 (Western European)'), /\b4 of 15\b/]);
  await expect(encoding).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('option', { name: 'windows-1253 (Greek)' })).toBeVisible();

  const next = await recordKeys(pageKeys.down);
  expect(next).toSay(spoken('windows-1253 (Greek)'));
  const chosen = await recordKeys(pageKeys.enter);
  expect(chosen).toSay(spoken('windows-1253 (Greek)'));
  await expect(encoding).toContainText('windows-1253 (Greek)');
  await expect(encoding).toBeFocused();
});

test('Save and Revert say their section, and that they are unavailable until something changed', async ({
  page,
  screenReader: { speech, recordKeys, walkTo, expectWalk, keys },
}) => {
  await openAndListen(page, speech, PATH);
  await tabTo({ recordKeys, walkTo, keys }, { words: 'Speech buffer size' });

  await expectWalk(pageKeys.tab, [
    { say: [{ words: 'Save speech capture settings' }, STATE.unavailable], label: 'Save' },
    { say: [{ words: 'Revert speech capture settings' }, STATE.unavailable], label: 'Revert' },
  ]);

  // Changed through the browser, which focuses the field: typing isn't what is tested.
  await speech.record(() => bufferField(page).fill('500'));
  await expectWalk(pageKeys.tab, [
    { say: { words: 'Save speech capture settings' }, sayNot: STATE.unavailable, label: 'Save' },
    {
      say: { words: 'Revert speech capture settings' },
      sayNot: STATE.unavailable,
      label: 'Revert',
    },
  ]);
});

// A save announces Saved, with the restart note when one is needed, every time; the focus stays.
test('a save is announced', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await openAndListen(page, speech, PATH);
  await tabTo({ recordKeys, walkTo, keys }, { words: 'Speech buffer size' });
  const size = bufferField(page);

  // With the button: the new value waits for a restart.
  await speech.record(() => size.fill('500'));
  await recordKeys(pageKeys.tab);
  const first = await recordKeys(pageKeys.enter);
  expect(first).toSay({ words: SAVED_RESTART });
  await expect(button(page, 'Save speech capture settings')).toBeFocused();
  expect((await getConfig(bridge)).buffer.maxEntries).toBe(10_000);

  // With Enter in the field: back to the value in use, which needs no restart.
  await recordKeys(pageKeys.shiftTab);
  await speech.record(() => size.fill('10000'));
  const second = await recordKeys(pageKeys.enter);
  expect(second).toSay(/\bSaved\.?(?!\s*Restart)/i);
  expect(second).not.toSay({ words: 'Restart the bridge' });
  await expect(size).toBeFocused();

  // Once more: said again, though it is the same message.
  await speech.record(() => size.fill('500'));
  const third = await recordKeys(pageKeys.enter);
  expect(third).toSay({ words: SAVED_RESTART });
  await expect(size).toBeFocused();
});

test('an invalid value moves the focus to its field, which says invalid and why', async ({
  page,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await openAndListen(page, speech, PATH);
  await tabTo({ recordKeys, walkTo, keys }, { words: 'Speech buffer size' });
  await speech.record(() => bufferField(page).fill('lots'));
  await recordKeys(pageKeys.tab);
  await expect(button(page, 'Save speech capture settings')).toBeFocused();

  const refused = await recordKeys(pageKeys.enter);
  await expect(bufferField(page)).toBeFocused();
  expect(refused).toSay([{ words: 'Speech buffer size' }, INVALID, WHOLE_NUMBER]);
});

stubbedTest(
  'a refusal of the bridge is heard, at the field it names',
  async ({ page, stub, screenReader: { speech, recordKeys, walkTo, keys } }) => {
    stub.refuse('PUT /config', 'INVALID_REQUEST', 'buffer.maxEntries: too large for this VM', {
      field: 'buffer.maxEntries',
    });
    await openAndListen(page, speech, `./${PATH}`);
    await tabTo({ recordKeys, walkTo, keys }, { words: 'Speech buffer size' });
    await speech.record(() => bufferField(page).fill('500'));

    const refused = await recordKeys(pageKeys.enter);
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
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await updateConfig(bridge, { buffer: { maxEntries: 500 } });
  await openAndListen(page, speech, PATH);

  const focused = await tabTo({ recordKeys, walkTo, keys }, { words: 'Speech buffer size' });
  expect(focused).toSay([
    { words: '500' },
    spoken('Restart pending, in use: 10000.'),
    { words: BUFFER_HELP },
  ]);
});

// The box of pending changes is found by its heading and lists each change; Check again announces
// the result.
test('the box of pending changes', async ({
  page,
  bridge,
  restartBridge,
  screenReader: { speech, recordKeys, walkKeys, walkTo, keys },
}) => {
  await updateConfig(bridge, { buffer: { maxEntries: 500 }, log: { level: 'debug' } });
  await openAndListen(page, speech, PATH);

  // The heading key finds it first, before the sections; the arrows read its list.
  await recordKeys(keys.top);
  await walkTo(keys.nextHeadingAt(2), { words: '2 changes wait for a restart' }, { max: 1 });
  const read = await walkKeys(pageKeys.down, { until: { words: 'Check again' } });
  expect(read).toSay([
    /Speech buffer size:\s+1\s*0\s*0\s*0\s*0\s+(?:→|right(?:wards)? arrow)?\s*500/,
    /Log level:\s+info\s+(?:→|right(?:wards)? arrow)?\s*debug/,
    { words: 'Restarting the bridge empties the recorded speech and sessions.' },
  ]);

  // Without a restart: the answer is said, and the focus stays on the button. The arrows left
  // NVDA's cursor on it, so Enter activates it.
  const check = page.getByRole('button', { name: 'Check again' });
  const still = await recordKeys(pageKeys.enter);
  expect(still).toSay({ words: 'Checked: 2 changes wait for a restart.' });
  await expect(check).toBeFocused();

  // After the restart the box goes away with its button: the focus goes to the answer.
  await restartBridge();
  const done = await recordKeys(pageKeys.enter);
  expect(done).toSay({ words: 'No changes wait for a restart.' });
  await expect(page.getByRole('status').filter({ hasText: 'No changes wait' })).toBeFocused();
  await expect(check).toHaveCount(0);
});

test('a setting set by a flag is read as label, value and what sets it', async ({
  page,
  screenReader: { speech, recordKeys, walkKeys, walkTo, keys },
}) => {
  await openAndListen(page, speech, PATH);
  // The harness starts the bridge under test with `--tcp-port 0`.
  await recordKeys(keys.top);
  await walkTo(keys.nextHeadingAt(2), { words: 'Speech capture' }, { max: 2 });
  const read = await walkKeys(pageKeys.down, {
    until: { words: 'Change it where the bridge is started' },
  });
  expect(read).toSayInOrder([
    { words: 'TCP port' },
    { words: '0' },
    { words: 'Set by' },
    spoken('--tcp-port'),
  ]);
  await expect(page.getByRole('textbox', { name: 'TCP port' })).toHaveCount(0);
});

// The color theme is a named group; each choice is read once with its description and changes with
// the arrows.
test('the color theme group', async ({
  page,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await openAndListen(page, speech, PATH);
  // The section's landmark, then Tab: the group is one stop, on the checked theme.
  await recordKeys(keys.top);
  await walkTo(keys.nextLandmark, /^Appearance\b/);
  const light = await recordKeys(pageKeys.tab);
  expect(light).toSay([{ words: 'Light' }, STATE.checked]);
  // JAWS says the group's name only when the focus comes from a control (docs/usage/nvda-and-jaws.md).
  if (keys.name === 'nvda') expect(light).toSay({ words: 'Color theme' });
  else notAsserted(keys, "the group's name, reached from its landmark");
  expect(light).toSay({ words: 'Default light scheme' }, { times: 1 });

  // Radio buttons take the arrows in focus mode: the next one is checked.
  const dark = await recordKeys(pageKeys.down);
  expect(dark).toSay([{ words: 'Dark' }, STATE.checked]);
  expect(dark).toSay({ words: 'Default dark scheme' }, { times: 1 });
  await expect(page.getByRole('radio', { name: /^Dark Default/ })).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

stubbedTest(
  'unreadable settings are announced, and Try again shows them',
  async ({ page, stub, screenReader: { speech, recordKeys, walkTo, keys } }) => {
    stub.down();
    // Say all, not the reading after loading: JAWS doesn't read the page by itself.
    const loaded = await openAndRead(page, speech, recordKeys, keys, `./${PATH}`);
    expect(loaded).toSay(spoken("The bridge is not reachable, so its settings can't be read."));

    await tabTo({ recordKeys, walkTo, keys }, { words: 'Try again' });
    stub.up();
    const shown = await recordKeys(pageKeys.enter, { quietFor: 2000 });
    await expect(bufferField(page)).toHaveValue('10000');
    // The button went away: the first section's heading has the focus and says so.
    expect(shown).toSay({ words: 'Speech capture' });
    await expect(page.getByRole('heading', { level: 2, name: 'Speech capture' })).toBeFocused();
  },
);
