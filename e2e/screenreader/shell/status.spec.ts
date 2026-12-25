// The bridge status in the header of every page, in front of the stub: only it can put a service in
// trouble or take the bridge away on demand.
import type { ServiceStatusDto } from '@screenreader-speech-capture/shared';
import type { Page } from '@playwright/test';
import type { ScreenReader, SpeechRecorder } from '@screenreader-speech-capture/client/playwright';
import type { StubBridge } from '../../support/stub-bridge.js';
import {
  expect,
  openAndListen,
  PAGE_LOAD,
  stubbedTest as test,
  openAndRead,
} from '../harness/fixtures.js';
import { railLink } from '../harness/shell.js';
import { pageKeys } from '../harness/page-keys.js';

type State = ServiceStatusDto['state'];

/** Puts the Playwright server into this state; returns what its chip says. */
function services(stub: StubBridge, playwright: State) {
  stub.setPlaywright(playwright);
  return { playwright: `Playwright ${stub.status.playwright.version}, ${playwright}` };
}

/** The words of the header's status: its chips, its button and the results of a refresh. */
const STATUS_WORDS =
  /\b(Playwright|Bridge (unreachable|connected|still unreachable)|Refresh status)\b/i;

const refresh = (page: Page) => page.getByRole('button', { name: 'Refresh status' });

/** Opens `name` from the rail with `Enter`, and returns what that says. */
async function changePage(
  page: Page,
  speech: SpeechRecorder,
  recordKeys: ScreenReader['recordKeys'],
  name: string,
) {
  await speech.record(() => railLink(page, name).focus());
  const changed = await recordKeys(pageKeys.enter);
  await expect(page).toHaveTitle(`${name} · Screenreader Speech Capture`);
  return changed;
}

test('each chip is read once, with name, version and state', async ({
  page,
  stub,
  screenReader: { speech, recordKeys, keys },
}) => {
  const chips = services(stub, 'running');
  await openAndListen(page, speech, './');
  await recordKeys(keys.top);
  const read = await recordKeys(keys.sayAll, { ...PAGE_LOAD, timeout: 60_000 });

  for (const chip of Object.values(chips)) expect(read).toSay({ words: chip }, { times: 1 });
});

test('while all is well, loading and changing pages say nothing about the status', async ({
  page,
  stub,
  screenReader: { speech, recordKeys, keys },
}) => {
  const chips = services(stub, 'running');
  // Loading reads the page, chips included: each once, and nothing more of the status.
  // Say all, not the reading after loading: JAWS doesn't read the page by itself.
  const loaded = await openAndRead(page, speech, recordKeys, keys, './');
  for (const chip of Object.values(chips)) expect(loaded).toSay({ words: chip }, { times: 1 });
  expect(loaded).not.toSay(/\bBridge (unreachable|connected)\b/i);

  for (const name of ['Settings', 'Setup', 'Monitor']) {
    const changed = await changePage(page, speech, recordKeys, name);
    expect(changed, `opening ${name}`).not.toSay(STATUS_WORDS);
  }
});

test('a crashed or failed service is announced once, and not again on the next page', async ({
  page,
  stub,
  screenReader: { speech, recordKeys, keys },
}) => {
  const chips = services(stub, 'crashed');
  // Say all, not the reading after loading: JAWS doesn't read the page by itself.
  const loaded = await openAndRead(page, speech, recordKeys, keys, './');
  for (const chip of Object.values(chips)) expect(loaded).toSay({ words: chip }, { times: 1 });

  for (const name of ['Settings', 'Setup']) {
    const changed = await changePage(page, speech, recordKeys, name);
    expect(changed, `opening ${name}`).not.toSay(/\b(crashed|failed)\b/i);
  }
});

test('an unreachable bridge is announced, and not again on the next page', async ({
  page,
  stub,
  screenReader: { speech, recordKeys, keys },
}) => {
  stub.down();
  // The page's own messages say it while it loads ("The bridge is not reachable."); the header
  // doesn't add its own.
  // Say all, not the reading after loading: JAWS doesn't read the page by itself.
  const loaded = await openAndRead(page, speech, recordKeys, keys, './');
  expect(loaded).toSay({ words: 'not reachable' });
  // The header's line may be read twice: NVDA reads it again when an alert cuts in. An
  // announcement of the header's own would start with the status.
  expect(loaded).not.toSay(/^\s*(?:alert\s+)?Bridge (?:still )?unreachable\b/i);

  // The next page's own message is about its own content ("its settings can't be read"); the
  // header's status isn't said again.
  const changed = await changePage(page, speech, recordKeys, 'Settings');
  expect(changed).not.toSay({ words: 'Bridge unreachable' });
});

test('Refresh status says its name; a retry that fails is announced', async ({
  page,
  stub,
  screenReader: { speech, recordKeys },
}) => {
  stub.down();
  await openAndListen(page, speech, './');
  const focused = await speech.record(() => refresh(page).focus());
  expect(focused).toSay({ words: 'Refresh status' });

  // Every time: a second failure in a row is said again.
  for (const attempt of ['first', 'second']) {
    const retried = await recordKeys(pageKeys.enter);
    expect(retried, `the ${attempt} retry`).toSay({ words: 'Bridge still unreachable' });
    await expect(refresh(page)).toBeFocused();
  }
});

test("a retry that succeeds is announced, and the focus isn't lost", async ({
  page,
  stub,
  screenReader: { speech, recordKeys },
}) => {
  stub.down();
  await openAndListen(page, speech, './');
  await speech.record(() => refresh(page).focus());

  stub.up();
  const retried = await recordKeys(pageKeys.enter);
  expect(retried).toSay({ words: 'Bridge connected' });
  await expect(refresh(page)).toHaveCount(0);

  // The focus stayed in the header: the next Tab goes on to the rail, not to the page's start.
  const next = await recordKeys(pageKeys.tab);
  await expect(railLink(page, 'Monitor')).toBeFocused();
  expect(next).toSay({ words: 'Monitor' });
});
