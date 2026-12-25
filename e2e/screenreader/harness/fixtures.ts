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
  type ScreenReader,
  type ScreenReaderKeys,
  type SpeechRecorder,
} from '@screenreader-speech-capture/client/playwright';
import { startBridge } from '../../support/bridge-process.js';
import { startUiServer } from '../../support/ui-server.js';
import { open, test as bridgeTest } from '../../ui/fixtures.js';
import { test as stubTest } from '../../ui/stubbed/fixtures.js';
import { pageLoadQuietMs, recordingBridgeUrl, testAddress } from './environment.js';

/**
 * The client's fixture, which first presses `Shift` on the VM: a `Shift` that an earlier test's
 * `Shift+Tab` left held down would make every key of this one act shifted (#1014). The press
 * releases it, so a stuck key fails one test and not all that follow.
 */
const vmTest = speechTest.extend<{ releasedShift: void }>({
  releasedShift: [
    async ({ screenReader }, use) => {
      await screenReader.pressKeys('Shift', { expectedTarget: 'any' });
      await use();
    },
    { auto: true },
  ],
});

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
export const test = mergeTests(vmTest, bridgeTest).extend({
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
export const stubbedTest = mergeTests(vmTest, stubTest).extend({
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
export const installedTest = vmTest.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright needs the destructuring pattern.
  baseURL: async ({}, use) => {
    await use(new URL('ui/', `${recordingBridgeUrl().replace(/\/*$/, '')}/`).href);
  },
});

/**
 * The UI in front of the recording bridge itself, served from this machine, so its log is not hidden:
 * what the screen reader says comes back as new rows. Only for `monitor/exposed-log.spec.ts`.
 * That bridge records the test: only read it, don't change anything in this UI.
 */
export const exposedTest = vmTest.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright needs the destructuring pattern.
  baseURL: async ({}, use) => {
    await underTest(recordingBridgeUrl(), use);
  },
});

/**
 * `exposedTest` as if opened on the bridge's own machine: the log is hidden, and what the screen
 * reader says comes back into it. This is the installed UI's feedback, with the build under test.
 */
export const localRecordingTest = exposedTest.extend({
  page: async ({ page }, use) => {
    await page.setExtraHTTPHeaders({ [LOCAL_HEADER]: '1' });
    await use(page);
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

type RecordKeys = ScreenReader['recordKeys'];

/**
 * Opens a page and returns what the screen reader says of its text. NVDA reads the page by itself
 * after loading (*Automatic Say All on page load*), with what the page announces then. JAWS says its
 * title and page summary and waits, so it is told to say all. Use it instead of
 * {@link openAndListen} when the test asserts on what the page says.
 */
export async function openAndRead(
  page: Page,
  speech: SpeechRecorder,
  recordKeys: RecordKeys,
  keys: ScreenReaderKeys,
  path?: string,
) {
  const loaded = await openAndListen(page, speech, path);
  return keys.name === 'nvda' ? loaded : readPage(recordKeys, keys);
}

/** Say all from the top of the page that is open, with the times of reading a page. */
export async function readPage(recordKeys: RecordKeys, keys: ScreenReaderKeys) {
  await recordKeys(keys.top);
  return recordKeys(keys.sayAll, { ...PAGE_LOAD, timeout: 60_000 });
}
