// The speech test of the Setup page (docs/ROADMAP.md#m9-e2e-tests-, `setup/speech-test.spec.ts`).
// In front of the stub only: it decides what "arrives", and **Send Insert+T** sends nothing there
// (a real bridge would type on its machine). The screen reader's own speech goes to the recording
// bridge, never to the stub, so it can't pass the check.
import type { Page } from '@playwright/test';
import type {
  NativeInputFixtures,
  SpeechCapture,
} from '@screenreader-speech-capture/client/playwright';
import type { SessionDto } from '@screenreader-speech-capture/shared';
import type { StubBridge } from '../../support/stub-bridge.js';
import { expect, hiddenStubbedTest, openAndListen, stubbedTest } from '../harness/fixtures.js';
import { nvda } from '../harness/nvda.js';
import { STATE } from '../harness/page-structure.js';

const PATH = './setup';
/** What the stub's voice "says": the screen reader must never read it out by itself. */
const SPOKEN = 'Window title of the test';
const LISTENING = 'Listening. Make the screen reader speak, for example with a key press.';
const ARRIVED = 'Speech arrived.';
const NOTHING = 'Nothing arrived.';
const LOST = 'Connection lost, reconnecting';
// NVDA says "Insert+T" as "Insert plus T" (recorded on the VM).
const SEND = /\bSend Insert\s*(?:\+|plus)\s*T\b/i;

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const sendButton = (page: Page) => page.getByRole('button', { name: 'Send Insert+T' });
const result = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });
const arrived = (page: Page) => page.getByRole('list', { name: 'Speech that arrived' });
/** What the page sent that changes something, in order. */
const posts = (stub: StubBridge) => stub.requests.filter(({ route }) => route.startsWith('POST '));

/** The fixtures that press keys. */
type Keys = Pick<NativeInputFixtures, 'recordKeys' | 'walkKeys'>;

/** To the "Speech test" landmark, then `Tab` to Listen. Returns that `Tab`. */
async function tabToListen({ recordKeys, walkKeys }: Keys) {
  await recordKeys(nvda.top);
  await walkKeys(nvda.nextLandmark, { until: /^Speech test\b/i, max: 8 });
  return recordKeys(nvda.tab);
}

/** What the screen reader says while `action` runs and the page then shows `shown`. */
function heardUntil(
  page: Page,
  speech: Pick<SpeechCapture, 'record'>,
  action: () => unknown,
  shown: string,
) {
  return speech.record(
    async () => {
      await action();
      await expect(result(page, shown)).toBeVisible({ timeout: 40_000 });
    },
    { firstWithin: 3000, quietFor: 1500, timeout: 60_000 },
  );
}

stubbedTest(
  'Listen, Send Insert+T and Stop say whether they are available, and keep the focus',
  async ({ page, speech, recordKeys, walkKeys }) => {
    await openAndListen(page, speech, PATH);
    const listen = button(page, 'Listen');
    const stop = button(page, 'Stop');

    const first = await tabToListen({ recordKeys, walkKeys });
    expect(first).toSay({ words: 'Listen' });
    expect(first).not.toSay(STATE.unavailable);
    const send = await recordKeys(nvda.tab);
    expect(send).toSay(SEND);
    expect(send).not.toSay(STATE.unavailable);
    const stopped = await recordKeys(nvda.tab);
    expect(stopped).toSay([{ words: 'Stop' }, STATE.unavailable]);

    // Listening: Listen and Send are unavailable, Stop is available, and the focus stays.
    await recordKeys(nvda.shiftTab);
    await recordKeys(nvda.shiftTab);
    await expect(listen).toBeFocused();
    await recordKeys(nvda.enter, { quietFor: 1500 });
    await expect(result(page, 'Listening.')).toBeVisible();
    await expect(listen).toBeFocused();
    const busySend = await recordKeys(nvda.tab);
    expect(busySend).toSay([SEND, STATE.unavailable]);
    const busyStop = await recordKeys(nvda.tab);
    expect(busyStop).toSay({ words: 'Stop' });
    expect(busyStop).not.toSay(STATE.unavailable);

    // Stop: the focus stays on it, now unavailable again.
    await recordKeys(nvda.enter, { quietFor: 1500 });
    await expect(result(page, 'Listening.')).toHaveCount(0);
    await expect(stop).toBeFocused();
    const back = await recordKeys(nvda.shiftTab);
    expect(back).toSay(SEND);
    expect(back).not.toSay(STATE.unavailable);
  },
);

stubbedTest(
  "why the keys can't be sent is read",
  async ({ page, speech, stub, recordKeys, walkKeys }) => {
    const { status } = stub;
    stub.status = {
      ...status,
      input: {
        ...status.input,
        native: { available: false, backend: null, reason: 'only on Windows' },
      },
    };
    await openAndListen(page, speech, PATH);

    // Browse mode: to the button, then on with the arrows to the line below the buttons.
    await recordKeys(nvda.top);
    await walkKeys(nvda.nextButton, { until: SEND, max: 8 });
    const read = await walkKeys(nvda.down, { until: /can't be sent/i, max: 4 });
    expect(read).toSay(/Insert\s*(?:\+|plus)\s*T can't be sent: only on Windows/);
  },
);

stubbedTest(
  'speech that arrives is announced, never read out; the list of what arrived can be read afterwards',
  async ({ page, speech, stub, recordKeys, walkKeys }) => {
    await openAndListen(page, speech, PATH);
    await tabToListen({ recordKeys, walkKeys });

    const listening = await heardUntil(page, speech, () => recordKeys(nvda.enter), 'Listening.');
    expect(listening).toSay({ words: LISTENING });

    const heard = await heardUntil(page, speech, () => stub.say(SPOKEN), ARRIVED);
    expect(heard).toSay({ words: ARRIVED });
    expect(heard).not.toSay({ words: SPOKEN });

    // Afterwards, in browse mode: the list with what arrived.
    await expect(arrived(page).getByRole('listitem')).toHaveText([SPOKEN]);
    const read = await walkKeys(nvda.down, { until: { words: SPOKEN }, max: 8 });
    expect(read).toSay({ words: 'Speech that arrived' });
  },
);

stubbedTest(
  'nothing arriving is announced, and the hints can be read afterwards',
  async ({ page, speech, recordKeys, walkKeys }) => {
    await openAndListen(page, speech, PATH);
    await tabToListen({ recordKeys, walkKeys });
    await heardUntil(page, speech, () => recordKeys(nvda.enter), 'Listening.');

    // The test gives up after 30 s without speech.
    const silent = await speech.record(
      () => expect(result(page, NOTHING)).toBeVisible({ timeout: 40_000 }),
      { quietFor: 1500, timeout: 60_000 },
    );
    expect(silent).toSay({ words: NOTHING });

    const read = await walkKeys(nvda.down, { until: /Detect Language Changes/i, max: 12 });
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
  await keys.recordKeys(nvda.tab);
  await expect(sendButton(page)).toBeFocused();
}

stubbedTest(
  'keys that bring nothing are announced, and the hint can be read afterwards',
  async ({ page, speech, recordKeys, walkKeys }) => {
    await openAndListen(page, speech, PATH);
    await tabToSend({ recordKeys, walkKeys }, page);

    // The stub answers at once, with nothing spoken.
    const silent = await heardUntil(page, speech, () => recordKeys(nvda.enter), NOTHING);
    expect(silent).toSay({ words: NOTHING });
    await expect(sendButton(page)).toBeFocused();
    const read = await walkKeys(nvda.down, { until: /\btroubleshooting\b/i, max: 8 });
    expect(read).toSay(/Insert\s*(?:\+|plus)\s*T was sent/);
  },
);

stubbedTest(
  'refused keys are announced with the reason',
  async ({ page, speech, stub, recordKeys, walkKeys }) => {
    stub.refuse('POST /input/keys', 'INPUT_DISABLED', 'There is no desktop to type into');
    await openAndListen(page, speech, PATH);
    await tabToSend({ recordKeys, walkKeys }, page);

    const failed = await heardUntil(page, speech, () => recordKeys(nvda.enter), 'The check failed');
    expect(failed).toSay({ words: 'The check failed: There is no desktop to type into' });
    await expect(sendButton(page)).toBeFocused();
  },
);

stubbedTest(
  'a connection lost while listening is announced, and so is the failure',
  async ({ page, speech, stub, recordKeys, walkKeys }) => {
    await openAndListen(page, speech, PATH);
    await tabToListen({ recordKeys, walkKeys });
    await heardUntil(page, speech, () => recordKeys(nvda.enter), 'Listening.');

    const lost = await heardUntil(page, speech, () => stub.dropStreams(), LOST);
    expect(lost).toSay({ words: LOST });

    // Still lost when the test gives up after 30 s: a failure, not silence.
    const failed = await speech.record(
      () => expect(result(page, 'The check failed')).toBeVisible({ timeout: 40_000 }),
      { quietFor: 1500, timeout: 60_000 },
    );
    expect(failed).toSay({ words: 'The check failed: The connection to the bridge was lost.' });
    expect(failed).not.toSay({ words: NOTHING });
  },
);

hiddenStubbedTest(
  "on the bridge's machine only the outcome is announced, and what arrived is hidden",
  async ({ page, speech, stub, recordKeys, walkKeys }) => {
    await openAndListen(page, speech, PATH);
    await tabToListen({ recordKeys, walkKeys });

    // The progress is shown, not announced: the screen reader's speech would pass the check.
    const started = await recordKeys(nvda.enter, { quietFor: 1500 });
    await expect(page.getByText(LISTENING)).toBeVisible();
    expect(started).not.toSay({ words: LISTENING });

    const heard = await heardUntil(page, speech, () => stub.say(SPOKEN), ARRIVED);
    expect(heard).toSay({ words: ARRIVED });
    expect(heard).not.toSay({ words: SPOKEN });

    // The list is there, but not for the screen reader.
    await expect(page.getByText(SPOKEN)).toBeVisible();
    await expect(arrived(page)).toHaveCount(0);
    await recordKeys(nvda.top);
    const read = await recordKeys(nvda.sayAll, { firstWithin: 5000, quietFor: 3000 });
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
  async ({ page, speech, stub, recordKeys, walkKeys }) => {
    stub.status = { ...stub.status, session: { current: RUNNING, count: 1 } };
    await openAndListen(page, speech, PATH);
    await tabToListen({ recordKeys, walkKeys });
    await recordKeys(nvda.tab);

    const asked = await recordKeys(nvda.enter, { quietFor: 1500 });
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(asked).toSay([
      /\bSend Insert\s*(?:\+|plus)\s*T during a session\b/i,
      { words: 'A session is running.' },
      { words: 'the speech they cause is recorded in that session.' },
    ]);

    // Cancel has the focus; NVDA's cursor may have read on past it (#708).
    await expect(button(page, 'Cancel')).toBeFocused();
    await recordKeys(nvda.tab);
    await recordKeys(nvda.shiftTab);
    const cancelled = await recordKeys(nvda.enter, { quietFor: 1500 });
    await expect(page.getByRole('dialog')).toBeHidden();
    expect(cancelled).toSay(SEND);
    await expect(sendButton(page)).toBeFocused();
    expect(posts(stub)).toEqual([]);
  },
);

stubbedTest(
  'leaving the tab stops a running test without a late announcement',
  async ({ page, speech, stub, recordKeys, walkKeys }) => {
    await openAndListen(page, speech, PATH);
    await tabToListen({ recordKeys, walkKeys });
    await heardUntil(page, speech, () => recordKeys(nvda.enter), 'Listening.');

    // To the Instructions tab, by its link.
    await recordKeys(nvda.top);
    await walkKeys(nvda.tab, { until: /\bInstructions\b/i, max: 8 });
    await speech.record(
      async () => {
        await recordKeys(nvda.enter);
        await expect(page).toHaveURL(/\/setup\/instructions$/);
      },
      { firstWithin: 5000, quietFor: 3000, timeout: 45_000 },
    );

    // What would have passed the test arrives, and the time the test waits (30 s) runs out:
    // nothing is said about either.
    const late = await speech.record(
      async () => {
        stub.say(SPOKEN);
        await page.waitForTimeout(32_000);
      },
      { firstWithin: 33_000, quietFor: 1500, timeout: 60_000 },
    );
    expect(late).not.toSay([{ words: NOTHING }, { words: ARRIVED }, { words: SPOKEN }]);
  },
);
