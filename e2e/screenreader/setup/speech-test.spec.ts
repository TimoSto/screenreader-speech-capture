// The speech test of the Setup page (docs/ROADMAP.md#m9-e2e-tests-, `setup/speech-test.spec.ts`).
// In front of the stub only: it decides what "arrives", and **Send Insert+T** sends nothing there
// (a real bridge would type on its machine). The screen reader's own speech goes to the recording
// bridge, never to the stub, so it can't pass the check.
import type { Page } from '@playwright/test';
import type { SessionDto } from '@screenreader-speech-capture/shared';
import type { StubBridge } from '../../support/stub-bridge.js';
import { expect, hiddenStubbedTest, openAndListen, stubbedTest } from '../harness/fixtures.js';
import { nvda } from '../harness/nvda.js';
import { STATE } from '../harness/page-structure.js';

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `text` as words of its own, with any whitespace between them. */
const words = (text: string): RegExp =>
  new RegExp(
    `(?<![\\w-])${text.trim().split(/\s+/).map(escapeRegExp).join('\\s+')}(?![\\w-])`,
    'i',
  );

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

/** To the "Speech test" landmark, then `Tab` to Listen. Returns what that `Tab` said. */
async function tabToListen({ recordKeys, walkKeys }: Keys): Promise<string> {
  await recordKeys(nvda.top);
  await walkKeys(nvda.nextLandmark, { until: /^Speech test\b/i, max: 8 });
  return (await recordKeys(nvda.tab)).text;
}

/** The fixture's `speech`, as far as these tests record with it. */
interface SpeechRecorder {
  record(
    action: () => Promise<unknown>,
    options?: { firstWithin?: number; quietFor?: number; timeout?: number },
  ): Promise<{ text: string }>;
}

/** What the screen reader says while `action` runs and the page then shows `shown`. */
function heardUntil(page: Page, speech: SpeechRecorder, action: () => unknown, shown: string) {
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
    expect(first).toMatch(words('Listen'));
    expect(first).not.toMatch(STATE.unavailable);
    const send = await recordKeys(nvda.tab);
    expect(send.text).toMatch(SEND);
    expect(send.text).not.toMatch(STATE.unavailable);
    const stopped = await recordKeys(nvda.tab);
    expect(stopped.text).toMatch(words('Stop'));
    expect(stopped.text).toMatch(STATE.unavailable);

    // Listening: Listen and Send are unavailable, Stop is available, and the focus stays.
    await recordKeys(nvda.shiftTab);
    await recordKeys(nvda.shiftTab);
    await expect(listen).toBeFocused();
    await recordKeys(nvda.enter, { quietFor: 1500 });
    await expect(result(page, 'Listening.')).toBeVisible();
    await expect(listen).toBeFocused();
    const busySend = await recordKeys(nvda.tab);
    expect(busySend.text).toMatch(SEND);
    expect(busySend.text).toMatch(STATE.unavailable);
    const busyStop = await recordKeys(nvda.tab);
    expect(busyStop.text).toMatch(words('Stop'));
    expect(busyStop.text).not.toMatch(STATE.unavailable);

    // Stop: the focus stays on it, now unavailable again.
    await recordKeys(nvda.enter, { quietFor: 1500 });
    await expect(result(page, 'Listening.')).toHaveCount(0);
    await expect(stop).toBeFocused();
    const back = await recordKeys(nvda.shiftTab);
    expect(back.text).toMatch(SEND);
    expect(back.text).not.toMatch(STATE.unavailable);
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
    const said = read.map((step) => step.text);
    expect(said.join(' ')).toMatch(/Insert\s*(?:\+|plus)\s*T can't be sent: only on Windows/i);
  },
);

stubbedTest(
  'speech that arrives is announced, never read out; the list of what arrived can be read afterwards',
  async ({ page, speech, stub, recordKeys, walkKeys }) => {
    await openAndListen(page, speech, PATH);
    await tabToListen({ recordKeys, walkKeys });

    const listening = await heardUntil(page, speech, () => recordKeys(nvda.enter), 'Listening.');
    expect(listening.text).toMatch(words(LISTENING));

    const heard = await heardUntil(page, speech, () => stub.say(SPOKEN), ARRIVED);
    expect(heard.text).toMatch(words(ARRIVED));
    expect(heard.text).not.toMatch(words(SPOKEN));

    // Afterwards, in browse mode: the list with what arrived.
    await expect(arrived(page).getByRole('listitem')).toHaveText([SPOKEN]);
    const read = await walkKeys(nvda.down, { until: words(SPOKEN), max: 8 });
    expect(read.map((step) => step.text).join(' ')).toMatch(words('Speech that arrived'));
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
    expect(silent.text).toMatch(words(NOTHING));

    const read = await walkKeys(nvda.down, { until: /Detect Language Changes/i, max: 12 });
    const said = read.map((step) => step.text).join(' ');
    expect(said).toMatch(words('Select the socket voice'));
    expect(said).toMatch(words('The voice must send to port 4449'));
    expect(said).toMatch(words('troubleshooting'));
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
    expect(silent.text).toMatch(words(NOTHING));
    await expect(sendButton(page)).toBeFocused();
    const read = await walkKeys(nvda.down, { until: /\btroubleshooting\b/i, max: 8 });
    expect(read.map((step) => step.text).join(' ')).toMatch(/Insert\s*(?:\+|plus)\s*T was sent/i);
  },
);

stubbedTest(
  'refused keys are announced with the reason',
  async ({ page, speech, stub, recordKeys, walkKeys }) => {
    stub.refuse('POST /input/keys', 'INPUT_DISABLED', 'There is no desktop to type into');
    await openAndListen(page, speech, PATH);
    await tabToSend({ recordKeys, walkKeys }, page);

    const failed = await heardUntil(page, speech, () => recordKeys(nvda.enter), 'The check failed');
    expect(failed.text).toMatch(words('The check failed: There is no desktop to type into'));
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
    expect(lost.text).toMatch(words(LOST));

    // Still lost when the test gives up after 30 s: a failure, not silence.
    const failed = await speech.record(
      () => expect(result(page, 'The check failed')).toBeVisible({ timeout: 40_000 }),
      { quietFor: 1500, timeout: 60_000 },
    );
    expect(failed.text).toMatch(words('The check failed: The connection to the bridge was lost.'));
    expect(failed.text).not.toMatch(words(NOTHING));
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
    expect(started.text).not.toMatch(words(LISTENING));

    const heard = await heardUntil(page, speech, () => stub.say(SPOKEN), ARRIVED);
    expect(heard.text).toMatch(words(ARRIVED));
    expect(heard.text).not.toMatch(words(SPOKEN));

    // The list is there, but not for the screen reader.
    await expect(page.getByText(SPOKEN)).toBeVisible();
    await expect(arrived(page)).toHaveCount(0);
    await recordKeys(nvda.top);
    const read = await recordKeys(nvda.sayAll, { firstWithin: 5000, quietFor: 3000 });
    expect(read.text).toMatch(words(ARRIVED));
    expect(read.text).not.toMatch(words(SPOKEN));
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
    expect(asked.text).toMatch(/\bSend Insert\s*(?:\+|plus)\s*T during a session\b/i);
    expect(asked.text).toMatch(words('A session is running.'));
    expect(asked.text).toMatch(words('the speech they cause is recorded in that session.'));

    // Cancel has the focus; NVDA's cursor may have read on past it (#708).
    await expect(button(page, 'Cancel')).toBeFocused();
    await recordKeys(nvda.tab);
    await recordKeys(nvda.shiftTab);
    const cancelled = await recordKeys(nvda.enter, { quietFor: 1500 });
    await expect(page.getByRole('dialog')).toBeHidden();
    expect(cancelled.text).toMatch(SEND);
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
    expect(late.text).not.toMatch(words(NOTHING));
    expect(late.text).not.toMatch(words(ARRIVED));
    expect(late.text).not.toMatch(words(SPOKEN));
  },
);
