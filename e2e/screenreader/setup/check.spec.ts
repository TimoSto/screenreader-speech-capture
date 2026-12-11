// The Setup check: is the VM set up? (docs/ROADMAP.md#m9-e2e-tests-, `setup/check.spec.ts`). The
// states of the status rows are the stub's; the bridge under test has one set of them only.
import type { Page } from '@playwright/test';
import type { StubBridge } from '../../support/stub-bridge.js';
import { expect, openAndListen, stubbedTest, test } from '../harness/fixtures.js';
import { nvda } from '../harness/nvda.js';

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `text` as words of its own, with any whitespace between them. */
const words = (text: string): RegExp =>
  new RegExp(
    `(?<![\\w-])${text.trim().split(/\s+/).map(escapeRegExp).join('\\s+')}(?![\\w-])`,
    'i',
  );

/** `parts` said in this order, with anything between them. */
const inOrder = (...parts: string[]): RegExp =>
  new RegExp(parts.map((part) => words(part).source).join('[\\s\\S]*?'), 'i');

const PATH = './setup';

// NVDA says "GitHub" as two words, "Git Hub" (recorded on the VM).
const onGitHub = (name: string) => new RegExp(`\\b${name} on Git\\s*Hub\\b`, 'i');

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const statusList = (page: Page) => page.getByRole('list', { name: 'Setup status' });
const warningRows = (page: Page) =>
  statusList(page).getByRole('listitem').filter({ hasText: 'Warning:' });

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

/** To the "Status" landmark, then `Tab` until `until`; returns what that `Tab` said. */
async function tabInStatus({ recordKeys, walkKeys }: Keys, until: RegExp, max = 8) {
  await recordKeys(nvda.top);
  await walkKeys(nvda.nextLandmark, { until: /^Status\b/i, max: 4 });
  const tabs = await walkKeys(nvda.tab, { until, max });
  return tabs.at(-1)!.text;
}

/**
 * A VM with a voice connected, native input through robotjs, window focus missing and MCP failed:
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
    mcp: { ...status.mcp, state: 'failed' },
  };
}

stubbedTest(
  'each status row is read with label and state, warnings as "Warning"; its links say what they belong to',
  async ({ page, speech, stub, recordKeys, walkKeys }) => {
    mixedStatus(stub);
    await openAndListen(page, speech, PATH);
    await expect(warningRows(page)).toHaveCount(2);

    // The arrows from the "Status" heading through the list, up to the button after it.
    await recordKeys(nvda.top);
    await walkKeys(nvda.nextHeadingAt(2), { until: /\bStatus\b/i, max: 1 });
    const read = await walkKeys(nvda.down, { until: /\bCheck again\b/i, max: 30 });
    const said = read.map((step) => step.text).join(' | ');
    for (const row of [
      ['Speech listener', 'Listening on port 4449 (windows-1252)'],
      // NVDA reads the voice's name "sscEnglish" as two words (recorded on the VM).
      ['Voice connected', '1 connection (voice ssc English)'],
      ['Native input', 'Available', 'robotjs'],
      ['Window focus', 'Warning', 'Not available: only on Windows', 'koffi'],
      ['Playwright server', 'Off'],
      ['Playwright MCP', 'Warning', 'Failed, version 0.0.86'],
    ]) {
      expect(said, row[0]).toMatch(inOrder(...row));
    }
    // Only the two rows with a problem are warnings.
    expect(said.match(/\bWarning\b/gi)).toHaveLength(2);

    // The links, with Tab: a library says it is on GitHub, a help link which row it helps with.
    const robotjs = await tabInStatus({ recordKeys, walkKeys }, /\brobotjs\b/i);
    expect(robotjs).toMatch(onGitHub('robotjs'));
    const koffi = await recordKeys(nvda.tab);
    expect(koffi.text).toMatch(onGitHub('koffi'));
    const help = await recordKeys(nvda.tab);
    expect(help.text).toMatch(words('Bringing the browser to the front (help for Window focus)'));
    const services = await walkKeys(nvda.tab, { until: /\bhelp for Playwright MCP\b/i, max: 3 });
    expect(services.at(-1)!.text).toMatch(words('Child services (help for Playwright MCP)'));
  },
);

test('Check again announces the number of warnings, every time, and keeps the focus', async ({
  page,
  speech,
  recordKeys,
  walkKeys,
}) => {
  // The bridge under test: no native input, and window focus only where the platform has it.
  await openAndListen(page, speech, PATH);
  const warnings = await warningRows(page).count();
  const result = `Checked: ${warnings} ${warnings === 1 ? 'warning' : 'warnings'}.`;
  await tabInStatus({ recordKeys, walkKeys }, /\bCheck again\b/i);
  const check = button(page, 'Check again');
  await expect(check).toBeFocused();

  for (const time of ['first', 'second']) {
    const checked = await recordKeys(nvda.enter, { quietFor: 1500 });
    expect(checked.text, time).toMatch(words(result));
    await expect(check, time).toBeFocused();
  }
});

test('the help link to the screen reader steps lands on that heading and reads it', async ({
  page,
  speech,
  recordKeys,
  walkKeys,
}) => {
  // No voice has connected to the bridge under test: "Voice connected" offers its help.
  await openAndListen(page, speech, PATH);
  const link = await tabInStatus({ recordKeys, walkKeys }, /\bhelp for Voice connected\b/i);
  expect(link).toMatch(words('Select the voice (help for Voice connected)'));

  const followed = await recordKeys(nvda.enter, { firstWithin: 5000, quietFor: 3000 });
  await expect(page).toHaveURL(/\/setup\/instructions#screen-reader-heading$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Screen reader' })).toBeInViewport();
  expect(followed.text).toMatch(words('Screen reader'));
  // Reading on goes on from the heading: its first line, not the top of the page.
  const next = await recordKeys(nvda.down);
  expect(next.text).toMatch(
    words('Select the socket voice of the language your screen reader speaks'),
  );
});

stubbedTest(
  'an unreachable bridge is announced, and Try again recovers',
  async ({ page, speech, stub, recordKeys, walkKeys }) => {
    stub.down();
    const loaded = await openAndListen(page, speech, PATH);
    expect(loaded.text).toMatch(words('The bridge is not reachable.'));

    const retry = await tabInStatus({ recordKeys, walkKeys }, /\bTry again\b/i);
    expect(retry).toMatch(words('Try again'));
    stub.up();
    // The stub's bridge is fine: no warnings. The button is the same, with its usual name.
    const recovered = await recordKeys(nvda.enter, { quietFor: 1500 });
    expect(recovered.text).toMatch(words('Checked: no warnings.'));
    await expect(button(page, 'Check again')).toBeFocused();
    await expect(statusList(page)).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: 'not reachable' })).toHaveCount(0);
  },
);
