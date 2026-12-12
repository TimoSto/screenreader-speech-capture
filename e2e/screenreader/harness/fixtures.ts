// The screen reader tests' `test` objects (e2e/README.md#screen-reader). Each is the client's
// Playwright fixture, which drives a browser on the VM and records the screen reader; they differ in
// the UI that `open(page)` opens. Their fixtures come from three places:
// - `speech`, `recordKeys`, `walkKeys`, `walkTo`, `expectWalk`: the client's fixture
//   (`@screenreader-speech-capture/client/playwright`), on the recording bridge on the VM;
// - `bridge`, `bridgeOptions`, `speechLog`, `mounted`: the UI tests' `ui/fixtures.ts`, with `bridge`
//   replaced here by one without native input;
// - `stub`: `ui/stubbed/fixtures.ts`.
import { mergeTests, type Page } from '@playwright/test';
import { LOCAL_HEADER } from '@screenreader-speech-capture/shared';
import {
  test as speechTest,
  type RecordDefaults,
  type ScreenReaderKeys,
  type SpeechRecorder,
} from '@screenreader-speech-capture/client/playwright';
import { startBridge } from '../../support/bridge-process.js';
import { startUiServer } from '../../support/ui-server.js';
import { open, test as bridgeTest } from '../../ui/fixtures.js';
import { test as stubTest } from '../../ui/stubbed/fixtures.js';
import { pageLoadQuietMs, recordingBridgeUrl, testAddress } from './environment.js';

/** A UI server the VM reaches, in front of the bridge at `bridgeUrl`, for the time of `use`. */
async function underTest(bridgeUrl: string, use: (baseUrl: string) => Promise<void>) {
  const ui = await startUiServer(bridgeUrl, testAddress());
  try {
    await use(`${ui.url}/ui/`);
  } finally {
    await ui.stop();
  }
}

/** The UI in front of a second bridge on this machine, `bridge`, which a fake voice speaks to. */
export const test = mergeTests(speechTest, bridgeTest).extend({
  bridge: async ({ bridgeOptions }, use) => {
    // Off, not faked: the UI must not offer to send keys that go nowhere.
    const bridge = await startBridge({ ...bridgeOptions, nativeInput: 'off' });
    await use(bridge);
    await bridge.stop();
  },
  baseURL: async ({ bridge }, use) => {
    await underTest(bridge.url, use);
  },
});

/**
 * The UI in front of the bridge under test, as if opened on the bridge's own machine: the browser
 * sends `LOCAL_HEADER`, as the bridge does for such a request, so the UI hides its log from the
 * screen reader. The installed UI hides it for real, but it is the VM's build, not the one under test.
 */
export const localTest = test.extend({
  page: async ({ page }, use) => {
    await page.setExtraHTTPHeaders({ [LOCAL_HEADER]: '1' });
    await use(page);
  },
});

/** The UI in front of `stub`, for what a real bridge can't produce on demand. */
export const stubbedTest = mergeTests(speechTest, stubTest).extend({
  baseURL: async ({ stub }, use) => {
    await underTest(stub.url, use);
  },
});

/**
 * The UI in front of `stub`, as if opened on the bridge's own machine: the log is hidden (see
 * `localTest`).
 */
export const localStubbedTest = stubbedTest.extend({
  page: async ({ page }, use) => {
    await page.setExtraHTTPHeaders({ [LOCAL_HEADER]: '1' });
    await use(page);
  },
});

/**
 * The UI the bridge on the VM serves itself, which hides its log from the screen reader. That bridge
 * records the test: only read it, don't change anything in this UI.
 */
export const installedTest = speechTest.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright needs the destructuring pattern.
  baseURL: async ({}, use) => {
    await use(new URL('ui/', `${recordingBridgeUrl().replace(/\/*$/, '')}/`).href);
  },
});

/**
 * The times of a step that loads a page (docs/usage/client.md#default-timings): the screen reader
 * reads the whole page after loading, with pauses of more than a second. Waiting for them to end
 * keeps that speech out of the next step. A recording still going at its `timeout` fails, and
 * reading a whole page takes longer than the default 10 s.
 */
export const PAGE_LOAD = {
  firstWithin: 5000,
  quietFor: pageLoadQuietMs(),
  timeout: 45_000,
} satisfies RecordDefaults;

/**
 * The times of a `speech.record` around a change in the page that the screen reader announces by
 * itself (a status, an alert, a live region): `speech.record` doesn't get the fixture's defaults
 * (docs/usage/client.md#default-timings), and the bridge's 2 s / 0.5 s end before NVDA has finished.
 */
export const ANNOUNCEMENT = { firstWithin: 3000, quietFor: 1500 } satisfies RecordDefaults;

/** Opens a page of the UI and returns what the screen reader says about it ({@link PAGE_LOAD}). */
export async function openAndListen(page: Page, speech: SpeechRecorder, path?: string) {
  return speech.record(() => open(page, path), PAGE_LOAD);
}

// The client's `expect`: Playwright's, plus the speech matchers `toSay` and `toSayInOrder`.
export { expect } from '@screenreader-speech-capture/client/playwright';
export { open } from '../../ui/fixtures.js';

type RecordKeys = Parameters<Parameters<typeof speechTest>[2]>[0]['recordKeys'];

/**
 * Opens a page and has the screen reader read it from the top with say all, so the recording holds
 * the page's text whatever the screen reader does by itself after loading: NVDA reads the page only
 * with its setting *Automatic Say All on page load*, JAWS says its title and page summary and
 * waits. Use it instead of {@link openAndListen} when the test asserts on what the page says.
 */
export async function openAndRead(
  page: Page,
  speech: SpeechRecorder,
  recordKeys: RecordKeys,
  keys: ScreenReaderKeys,
  path?: string,
) {
  await openAndListen(page, speech, path);
  return readPage(recordKeys, keys);
}

/** Say all from the top of the page that is open, with the times of reading a page. */
export async function readPage(recordKeys: RecordKeys, keys: ScreenReaderKeys) {
  await recordKeys(keys.top);
  return recordKeys(keys.sayAll, { ...PAGE_LOAD, timeout: 60_000 });
}
