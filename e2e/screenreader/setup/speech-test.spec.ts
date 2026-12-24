// The speech test of the Setup page (docs/ROADMAP.md#m9-e2e-tests-, `setup/speech-test.spec.ts`).
// In front of the stub only: it decides what "arrives", and **Send Insert+T** sends nothing there
// (a real bridge would type on its machine). The screen reader's own speech goes to the recording
// bridge, never to the stub, so it can't pass the check.
import type { Page } from '@playwright/test';
import type { SpeechRecorder } from '@screenreader-speech-capture/client/playwright';
import type { SessionDto } from '@screenreader-speech-capture/shared';
import type { StubBridge } from '../../support/stub-bridge.js';
import {
  ANNOUNCEMENT,
  expect,
  localStubbedTest,
  openAndListen,
  PAGE_LOAD,
  stubbedTest,
} from '../harness/fixtures.js';
import { tabTo, type Keys } from '../harness/keys.js';
import { STATE } from '../harness/page-structure.js';
import { tabToListen } from '../harness/setup.js';
import { button, status, dialog } from '../harness/ui.js';
import { pageKeys } from '../harness/page-keys.js';

const PATH = './setup';
/** What the stub's voice "says": the screen reader must never read it out by itself. */
const SPOKEN = 'Window title of the test';
const LISTENING = 'Listening. Make the screen reader speak, for example with a key press.';
const ARRIVED = 'Speech arrived.';
const NOTHING = 'Nothing arrived.';
const LOST = 'Connection lost, reconnecting';
// NVDA says "Insert+T" as "Insert plus T" (recorded on the VM).
const SEND = /\bSend Insert\s*(?:\+|plus)\s*T\b/i;

const sendButton = (page: Page) => page.getByRole('button', { name: 'Send Insert+T' });
const arrived = (page: Page) => page.getByRole('list', { name: 'Speech that arrived' });
/** What the page sent that changes something, in order. */
const posts = (stub: StubBridge) => stub.requests.filter(({ route }) => route.startsWith('POST '));

/** What the screen reader says while `action` runs and the page then shows `shown`. */
function heardUntil(page: Page, speech: SpeechRecorder, action: () => unknown, shown: string) {
  return speech.record(
    async () => {
      await action();
      await expect(status(page, shown)).toBeVisible({ timeout: 40_000 });
    },
    { firstWithin: 3000, quietFor: 1500, timeout: 60_000 },
  );
}

stubbedTest(
  'Listen, Send Insert+T and Stop say whether they are available, and keep the focus',
  async ({ page, screenReader: { speech, recordKeys, walkTo, expectWalk, keys } }) => {
    await openAndListen(page, speech, PATH);
    const listen = button(page, 'Listen');
    const stop = button(page, 'Stop');

    const first = await tabToListen({ recordKeys, walkTo, keys });
    expect(first).toSay({ words: 'Listen' });
    expect(first).not.toSay(STATE.unavailable);
    await expectWalk(pageKeys.tab, [
      { say: SEND, sayNot: STATE.unavailable, label: 'Send, available' },
      { say: [{ words: 'Stop' }, STATE.unavailable], label: 'Stop, unavailable' },
      { key: pageKeys.shiftTab, label: 'back to Send' },
      {
        key: pageKeys.shiftTab,
        label: 'back to Listen',
        check: () => expect(listen).toBeFocused(),
      },
    ]);

    // Listening: Listen and Send are unavailable, Stop is available, and the focus stays. The
    // Enter stays out of the walks: on the stub, what it announces may come after the recording.
    await recordKeys(pageKeys.enter);
    await expect(status(page, 'Listening.')).toBeVisible();
    await expect(listen).toBeFocused();
    await expectWalk(pageKeys.tab, [
      { say: [SEND, STATE.unavailable], label: 'Send, unavailable while listening' },
      { say: { words: 'Stop' }, sayNot: STATE.unavailable, label: 'Stop, available' },
    ]);

    // Stop: the focus stays on it, now unavailable again.
    await recordKeys(pageKeys.enter);
    await expect(status(page, 'Listening.')).toHaveCount(0);
    await expect(stop).toBeFocused();
    const back = await recordKeys(pageKeys.shiftTab);
    expect(back).toSay(SEND);
    expect(back).not.toSay(STATE.unavailable);
  },
);

stubbedTest(
  "why the keys can't be sent is read",
  async ({ page, stub, screenReader: { speech, recordKeys, walkKeys, walkTo, keys } }) => {
    const { status: before } = stub;
    stub.status = {
      ...before,
      input: {
        ...before.input,
        native: { available: false, backend: null, reason: 'only on Windows' },
      },
    };
    await openAndListen(page, speech, PATH);

    // Browse mode: to the button, then on with the arrows to the line below the buttons. The button
    // is unavailable without native input: NVDA's button key lists it, JAWS's skips it, so JAWS
    // gets there with Tab, which reaches an unavailable button too.
    if (keys.name === 'jaws') await tabTo({ recordKeys, walkTo, keys }, SEND);
    else {
      await recordKeys(keys.top);
      await walkTo(keys.nextButton, SEND);
    }
    const read = await walkKeys(pageKeys.down, { until: /can't be sent/, max: 4 });
    expect(read).toSay(/Insert\s*(?:\+|plus)\s*T can't be sent: only on Windows/);
  },
);

// Speech that arrives is announced, never read out; the list of what arrived can be read
// afterwards.
stubbedTest(
  'speech that arrives is announced, not read out',
  async ({ page, stub, screenReader: { speech, recordKeys, walkKeys, walkTo, keys } }) => {
    await openAndListen(page, speech, PATH);
    await tabToListen({ recordKeys, walkTo, keys });

    const listening = await heardUntil(
      page,
      speech,
      () => recordKeys(pageKeys.enter),
      'Listening.',
    );
    expect(listening).toSay({ words: LISTENING });

    const heard = await heardUntil(page, speech, () => stub.say(SPOKEN), ARRIVED);
    expect(heard).toSay({ words: ARRIVED });
    expect(heard).not.toSay({ words: SPOKEN });

    // Afterwards, in browse mode: the list with what arrived.
    await expect(arrived(page).getByRole('listitem')).toHaveText([SPOKEN]);
    const read = await walkKeys(pageKeys.down, { until: { words: SPOKEN } });
    expect(read).toSay({ words: 'Speech that arrived' });
  },
);

stubbedTest(
  'nothing arriving is announced, and the hints can be read afterwards',
  async ({ page, screenReader: { speech, recordKeys, walkKeys, walkTo, keys } }) => {
    await openAndListen(page, speech, PATH);
    await tabToListen({ recordKeys, walkTo, keys });
    await heardUntil(page, speech, () => recordKeys(pageKeys.enter), 'Listening.');

    // The test gives up after 30 s without speech.
    const silent = await speech.record(
      () => expect(status(page, NOTHING)).toBeVisible({ timeout: 40_000 }),
      { quietFor: 1500, timeout: 60_000 },
    );
    expect(silent).toSay({ words: NOTHING });

    const read = await walkKeys(pageKeys.down, { until: /Detect Language Changes/ });
    expect(read).toSay([
      { words: 'Select the socket voice' },
      { words: 'The voice must send to port 4449' },
      { words: 'troubleshooting' },
    ]);
  },
);

/** To Send Insert+T with Tab. */
async function tabToSend(keys: Keys, page: Page) {
  await tabToListen(keys);
  await keys.recordKeys(pageKeys.tab);
  await expect(sendButton(page)).toBeFocused();
}

stubbedTest(
  'keys that bring nothing are announced, and the hint can be read afterwards',
  async ({ page, screenReader: { speech, recordKeys, walkKeys, walkTo, keys } }) => {
    await openAndListen(page, speech, PATH);
    await tabToSend({ recordKeys, walkTo, keys }, page);

    // The stub answers at once, with nothing spoken.
    const silent = await heardUntil(page, speech, () => recordKeys(pageKeys.enter), NOTHING);
    expect(silent).toSay({ words: NOTHING });
    await expect(sendButton(page)).toBeFocused();
    const read = await walkKeys(pageKeys.down, { until: { words: 'troubleshooting' } });
    expect(read).toSay(/Insert\s*(?:\+|plus)\s*T was sent/);
  },
);

stubbedTest(
  'refused keys are announced with the reason',
  async ({ page, stub, screenReader: { speech, recordKeys, walkTo, keys } }) => {
    stub.refuse('POST /input/keys', 'INPUT_DISABLED', 'There is no desktop to type into');
    await openAndListen(page, speech, PATH);
    await tabToSend({ recordKeys, walkTo, keys }, page);

    const failed = await heardUntil(
      page,
      speech,
      () => recordKeys(pageKeys.enter),
      'The check failed',
    );
    expect(failed).toSay({ words: 'The check failed: There is no desktop to type into' });
    await expect(sendButton(page)).toBeFocused();
  },
);

stubbedTest(
  'a connection lost while listening is announced, and so is the failure',
  async ({ page, stub, screenReader: { speech, recordKeys, walkTo, keys } }) => {
    await openAndListen(page, speech, PATH);
    await tabToListen({ recordKeys, walkTo, keys });
    await heardUntil(page, speech, () => recordKeys(pageKeys.enter), 'Listening.');

    const lost = await heardUntil(page, speech, () => stub.dropStreams(), LOST);
    expect(lost).toSay({ words: LOST });

    // Still lost when the test gives up after 30 s: a failure, not silence.
    const failed = await speech.record(
      () => expect(status(page, 'The check failed')).toBeVisible({ timeout: 40_000 }),
      { quietFor: 1500, timeout: 60_000 },
    );
    expect(failed).toSay({ words: 'The check failed: The connection to the bridge was lost.' });
    expect(failed).not.toSay({ words: NOTHING });
  },
);

localStubbedTest(
  "on the bridge's machine only the outcome is announced, and what arrived is hidden",
  async ({ page, stub, screenReader: { speech, recordKeys, walkTo, keys } }) => {
    await openAndListen(page, speech, PATH);
    await tabToListen({ recordKeys, walkTo, keys });

    // The progress is shown, not announced: the screen reader's speech would pass the check.
    const started = await recordKeys(pageKeys.enter);
    await expect(page.getByText(LISTENING)).toBeVisible();
    expect(started).not.toSay({ words: LISTENING });

    const heard = await heardUntil(page, speech, () => stub.say(SPOKEN), ARRIVED);
    expect(heard).toSay({ words: ARRIVED });
    expect(heard).not.toSay({ words: SPOKEN });

    // The list is there, but not for the screen reader.
    await expect(page.getByText(SPOKEN)).toBeVisible();
    await expect(arrived(page)).toHaveCount(0);
    await recordKeys(keys.top);
    const read = await recordKeys(keys.sayAll, PAGE_LOAD);
    expect(read).toSay({ words: ARRIVED });
    expect(read).not.toSay({ words: SPOKEN });
  },
);

/** A session of the stub that is running. */
const RUNNING: SessionDto = {
  id: 7,
  name: 'checkout',
  run: null,
  client: null,
  startedAt: '2026-01-01T00:00:00.000Z',
  endedAt: null,
  startSeq: 0,
  firstSeq: null,
  lastSeq: null,
  entries: 0,
};

stubbedTest(
  'the question before sending keys during a session is read; Cancel returns the focus',
  async ({ page, stub, screenReader: { speech, recordKeys, walkTo, keys } }) => {
    stub.status = { ...stub.status, session: { current: RUNNING, count: 1 } };
    await openAndListen(page, speech, PATH);
    await tabToListen({ recordKeys, walkTo, keys });
    await recordKeys(pageKeys.tab);

    const asked = await recordKeys(pageKeys.enter);
    await expect(dialog(page)).toBeVisible();
    expect(asked).toSay([
      /\bSend Insert\s*(?:\+|plus)\s*T during a session\b/i,
      { words: 'A session is running.' },
      { words: 'the speech they cause is recorded in that session.' },
    ]);

    await expect(button(page, 'Cancel')).toBeFocused();
    const cancelled = await recordKeys(pageKeys.enter);
    await expect(dialog(page)).toBeHidden();
    expect(cancelled).toSay(SEND);
    await expect(sendButton(page)).toBeFocused();
    expect(posts(stub)).toEqual([]);
  },
);

stubbedTest(
  'leaving the tab stops a running test without a late announcement',
  async ({ page, stub, screenReader: { speech, recordKeys, walkTo, keys } }) => {
    await openAndListen(page, speech, PATH);
    await tabToListen({ recordKeys, walkTo, keys });
    await heardUntil(page, speech, () => recordKeys(pageKeys.enter), 'Listening.');

    // To the Instructions tab, by its link.
    await recordKeys(keys.top);
    await walkTo(pageKeys.tab, { words: 'Instructions' });
    await speech.record(async () => {
      await recordKeys(pageKeys.enter);
      await expect(page).toHaveURL(/\/setup\/instructions$/);
    }, PAGE_LOAD);

    // What would have passed the test arrives, and the time the test waits (30 s) runs out:
    // nothing is said about either.
    // The window for the first speech starts after the wait; what is said during it counts too.
    const late = await speech.record(async () => {
      stub.say(SPOKEN);
      await page.waitForTimeout(32_000);
    }, ANNOUNCEMENT);
    expect(late).not.toSay([{ words: NOTHING }, { words: ARRIVED }, { words: SPOKEN }]);
  },
);
