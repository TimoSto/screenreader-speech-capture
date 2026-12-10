// The bridge status in the header of every page, in front of the stub: only it can put a service in
// trouble or take the bridge away on demand.
import type { ServiceStatusDto } from '@screenreader-speech-capture/shared';
import type { Page } from '@playwright/test';
import type { StubBridge } from '../../support/stub-bridge.js';
import { expect, openAndListen, stubbedTest as test } from '../harness/fixtures.js';
import { nvda } from '../harness/nvda.js';

type State = ServiceStatusDto['state'];

/** Puts Playwright and MCP into these states; returns what their chips say. */
function services(stub: StubBridge, playwright: State, mcp: State) {
  const { status } = stub;
  stub.status = {
    ...status,
    playwright: { ...status.playwright, state: playwright },
    mcp: { ...status.mcp, state: mcp },
  };
  return {
    playwright: `Playwright ${status.playwright.version}, ${playwright}`,
    mcp: `MCP ${status.mcp.version}, ${mcp}`,
  };
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** How often `text` is said in `said`, as words of its own. */
const times = (said: { text: string }, text: string) =>
  said.text.match(new RegExp(`(?<![\\w-])${escapeRegExp(text)}(?![\\w-])`, 'gi'))?.length ?? 0;

/** The words of the header's status: its chips, its button and the results of a refresh. */
const STATUS_WORDS =
  /\b(Playwright|MCP|Bridge (unreachable|connected|still unreachable)|Refresh status)\b/i;

const railLink = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name, exact: true });
const refresh = (page: Page) => page.getByRole('button', { name: 'Refresh status' });

/** Opens `name` from the rail with `Enter`, and returns what that says. */
async function changePage(
  page: Page,
  speech: { record: (action: () => Promise<void>) => Promise<unknown> },
  recordKeys: (key: string) => Promise<{ text: string }>,
  name: string,
) {
  await speech.record(() => railLink(page, name).focus());
  const changed = await recordKeys(nvda.enter);
  await expect(page).toHaveTitle(`${name} · Speech Capture`);
  return changed;
}

test('each chip is read once, with name, version and state', async ({
  page,
  speech,
  recordKeys,
  stub,
}) => {
  const chips = services(stub, 'running', 'failed');
  await openAndListen(page, speech, './');
  await recordKeys(nvda.top);
  const read = await recordKeys(nvda.sayAll, {
    firstWithin: 5000,
    quietFor: 3000,
    timeout: 60_000,
  });

  for (const chip of Object.values(chips)) expect(times(read, chip), chip).toBe(1);
});

test('while all is well, loading and changing pages say nothing about the status', async ({
  page,
  speech,
  recordKeys,
  stub,
}) => {
  const chips = services(stub, 'running', 'running');
  // Loading reads the page, chips included: each once, and nothing more of the status.
  const loaded = await openAndListen(page, speech, './');
  for (const chip of Object.values(chips)) expect(times(loaded, chip), chip).toBe(1);
  expect(loaded.text).not.toMatch(/\bBridge (unreachable|connected)\b/i);

  for (const name of ['Settings', 'Setup', 'Monitor']) {
    const changed = await changePage(page, speech, recordKeys, name);
    expect(changed.text, `opening ${name}`).not.toMatch(STATUS_WORDS);
  }
});

test('a crashed or failed service is announced once, and not again on the next page', async ({
  page,
  speech,
  recordKeys,
  stub,
}) => {
  const chips = services(stub, 'crashed', 'failed');
  const loaded = await openAndListen(page, speech, './');
  for (const chip of Object.values(chips)) expect(times(loaded, chip), chip).toBe(1);

  for (const name of ['Settings', 'Setup']) {
    const changed = await changePage(page, speech, recordKeys, name);
    expect(changed.text, `opening ${name}`).not.toMatch(/\b(crashed|failed)\b/i);
  }
});

test('an unreachable bridge is announced, and not again on the next page', async ({
  page,
  speech,
  recordKeys,
  stub,
}) => {
  stub.down();
  // The page's own messages say it while it loads ("The bridge is not reachable."); the header
  // doesn't add its own.
  const loaded = await openAndListen(page, speech, './');
  expect(loaded.text).toMatch(/\bnot reachable\b/i);
  expect(times(loaded, 'Bridge unreachable')).toBeLessThanOrEqual(1);

  // The next page's own message is about its own content ("its settings can't be read"); the
  // header's status isn't said again.
  const changed = await changePage(page, speech, recordKeys, 'Settings');
  expect(changed.text).not.toMatch(/\bBridge unreachable\b/i);
});

test('Refresh status says its name; a retry that fails is announced', async ({
  page,
  speech,
  recordKeys,
  stub,
}) => {
  stub.down();
  await openAndListen(page, speech, './');
  const focused = await speech.record(() => refresh(page).focus());
  expect(focused.text).toMatch(/\bRefresh status\b/i);

  // Every time: a second failure in a row is said again.
  for (const attempt of ['first', 'second']) {
    const retried = await recordKeys(nvda.enter);
    expect(retried.text, `the ${attempt} retry`).toMatch(/\bBridge still unreachable\b/i);
    await expect(refresh(page)).toBeFocused();
  }
});

test("a retry that succeeds is announced, and the focus isn't lost", async ({
  page,
  speech,
  recordKeys,
  stub,
}) => {
  stub.down();
  await openAndListen(page, speech, './');
  await speech.record(() => refresh(page).focus());

  stub.up();
  const retried = await recordKeys(nvda.enter);
  expect(retried.text).toMatch(/\bBridge connected\b/i);
  await expect(refresh(page)).toHaveCount(0);

  // The focus stayed in the header: the next Tab goes on to the rail, not to the page's start.
  const next = await recordKeys(nvda.tab);
  await expect(railLink(page, 'Monitor')).toBeFocused();
  expect(next.text).toMatch(/\bMonitor\b/i);
});
