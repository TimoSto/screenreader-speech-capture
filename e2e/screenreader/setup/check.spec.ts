// The Setup check: is the VM set up? (docs/ROADMAP.md#m9-e2e-tests-, `setup/check.spec.ts`). The
// states of the status rows are the stub's; the bridge under test has one set of them only.
import type { Page } from '@playwright/test';
import type { SayPattern } from '@screenreader-speech-capture/client/playwright';
import type { StubBridge } from '../../support/stub-bridge.js';
import {
  expect,
  openAndListen,
  PAGE_LOAD,
  stubbedTest,
  test,
  openAndRead,
} from '../harness/fixtures.js';
import { tabIn, type Keys } from '../harness/keys.js';
import { button } from '../harness/ui.js';
import { spoken } from '../harness/patterns.js';
import { pageKeys } from '../harness/page-keys.js';

const PATH = './setup';

// NVDA says "GitHub" as two words, "Git Hub" (recorded on the VM).
const onGitHub = (name: string) => new RegExp(`\\b${name} on Git\\s*Hub\\b`, 'i');

const statusList = (page: Page) => page.getByRole('list', { name: 'Setup status' });
const warningRows = (page: Page) =>
  statusList(page).getByRole('listitem').filter({ hasText: 'Warning:' });

/** To the "Status" landmark, then `Tab` until `until`; returns that `Tab`. */
function tabInStatus(keys: Keys, until: SayPattern) {
  return tabIn(keys, /^Status\b/, until);
}

/**
 * A VM with a voice connected, native input through robotjs, window focus missing and the Playwright server failed:
 * rows that are fine, one with a library link, and two warnings.
 */
function mixedStatus(stub: StubBridge) {
  const { status } = stub;
  stub.status = {
    ...status,
    tcp: {
      ...status.tcp,
      connections: [{ id: 1, voice: 'sscEnglish', connectedAt: '2026-01-01T00:00:01.000Z' }],
    },
    input: {
      native: { available: true, backend: 'robotjs', reason: null },
      focus: { available: false, backend: 'koffi', reason: 'only on Windows' },
    },
    playwright: { ...status.playwright, state: 'failed' },
  };
}

// Each status row is read with label and state, warnings as "Warning"; its links say what they
// belong to.
stubbedTest(
  'the status rows and their links',
  async ({ page, stub, screenReader: { speech, recordKeys, walkKeys, walkTo, keys } }) => {
    mixedStatus(stub);
    await openAndListen(page, speech, PATH);
    await expect(warningRows(page)).toHaveCount(2);

    // The arrows from the "Status" heading through the list, up to the button after it.
    await recordKeys(keys.top);
    await walkTo(keys.nextHeadingAt(2), { words: 'Status' }, { max: 1 });
    const read = await walkKeys(pageKeys.down, { until: { words: 'Check again' }, max: 30 });
    for (const row of [
      ['Speech listener', 'Listening on port 4449 (windows-1252)'],
      // NVDA reads the voice's name "sscEnglish" as two words (recorded on the VM).
      ['Voice connected', '1 connection (voice ssc English)'],
      ['Native input', 'Available', 'robotjs'],
      ['Window focus', 'Warning', 'Not available: only on Windows', 'koffi'],
      ['Playwright server', 'Warning', 'Failed, version 1.65.1'],
    ]) {
      expect(read, row[0]).toSayInOrder(row.map(spoken));
    }
    // Only the two rows with a problem are warnings.
    expect(read).toSay({ words: 'Warning' }, { times: 2 });

    // The links, with Tab: a library says it is on GitHub, a help link which row it helps with.
    const robotjs = await tabInStatus({ recordKeys, walkTo, keys }, { words: 'robotjs' });
    expect(robotjs).toSay(onGitHub('robotjs'));
    const koffi = await recordKeys(pageKeys.tab);
    expect(koffi).toSay(onGitHub('koffi'));
    const help = await recordKeys(pageKeys.tab);
    expect(help).toSay(spoken('Bringing the browser to the front (help for Window focus)'));
    const services = await walkTo(
      pageKeys.tab,
      { words: 'help for Playwright server' },
      { max: 3 },
    );
    expect(services).toSay(spoken('Child services (help for Playwright server)'));
  },
);

test('Check again announces the number of warnings, every time, and keeps the focus', async ({
  page,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  // The bridge under test: no native input, and window focus only where the platform has it.
  await openAndListen(page, speech, PATH);
  const warnings = await warningRows(page).count();
  const result = `Checked: ${warnings} ${warnings === 1 ? 'warning' : 'warnings'}.`;
  await tabInStatus({ recordKeys, walkTo, keys }, { words: 'Check again' });
  const check = button(page, 'Check again');
  await expect(check).toBeFocused();

  for (const time of ['first', 'second']) {
    const checked = await recordKeys(pageKeys.enter);
    expect(checked, time).toSay({ words: result });
    await expect(check, time).toBeFocused();
  }
});

test('the help link to the screen reader steps lands on that heading and reads it', async ({
  page,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  // No voice has connected to the bridge under test: "Voice connected" offers its help.
  await openAndListen(page, speech, PATH);
  const link = await tabInStatus(
    { recordKeys, walkTo, keys },
    { words: 'help for Voice connected' },
  );
  expect(link).toSay(spoken('Select the voice (help for Voice connected)'));

  const followed = await recordKeys(pageKeys.enter, PAGE_LOAD);
  await expect(page).toHaveURL(/\/setup\/instructions#screen-reader-heading$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Screen reader' })).toBeInViewport();
  expect(followed).toSay({ words: 'Screen reader' });
  // Reading on goes on from the heading: its first line, not the top of the page.
  const next = await recordKeys(pageKeys.down);
  expect(next).toSay({
    words: 'Select the socket voice of the language your screen reader speaks',
  });
});

stubbedTest(
  'an unreachable bridge is announced, and Try again recovers',
  async ({ page, stub, screenReader: { speech, recordKeys, walkTo, keys } }) => {
    stub.down();
    // Say all, not the reading after loading: JAWS doesn't read the page by itself.
    const loaded = await openAndRead(page, speech, recordKeys, keys, PATH);
    expect(loaded).toSay({ words: 'The bridge is not reachable.' });

    const retry = await tabInStatus({ recordKeys, walkTo, keys }, { words: 'Try again' });
    expect(retry).toSay({ words: 'Try again' });
    stub.up();
    // The stub's bridge is fine: no warnings. The button is the same, with its usual name.
    const recovered = await recordKeys(pageKeys.enter);
    expect(recovered).toSay({ words: 'Checked: no warnings.' });
    await expect(button(page, 'Check again')).toBeFocused();
    await expect(statusList(page)).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: 'not reachable' })).toHaveCount(0);
  },
);
