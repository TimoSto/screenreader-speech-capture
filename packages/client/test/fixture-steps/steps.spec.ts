// Run by `fixture-steps.test.ts` through Playwright, not by Vitest: the fixture's steps in the report
// (docs/usage/client.md#steps-in-the-report) and its default timings
// (docs/usage/client.md#default-timings). A fake client and a fake `page` stand in for the bridge and
// the browser. A line marked `// step:<name>` is where the test expects a step's location.
import { expect } from '@playwright/test';
import { speechCaptureTest } from '../../src/adapters/in/playwright/fixture.js';
import { createKeyWalks, createTestSessions } from '../../src/main.js';

/** The options each recording call got, in order. */
const calls: { call: string; options: Record<string, unknown> }[] = [];

/** What the presses of `Tab` say, one after another; `boom` fails. */
const tabs = ['Name, edit', 'Save, button', 'Cancel, button'];
let tab = 0;

function recording(text: string) {
  return {
    status: text === '' ? 'no-speech' : 'silent',
    entries: text === '' ? [] : [{ seq: 1, text, timestamp: '2026-01-01T00:00:00.000Z' }],
    text,
    truncated: false,
    startSeq: 0,
    window: undefined,
  };
}

const client = {
  startSession: () => Promise.resolve({ id: 1, name: 't', replaced: undefined }),
  endSession: () => Promise.resolve(true),
  sessions: () => Promise.resolve({ sessions: [], current: undefined }),
  getSpeech: () => Promise.resolve({ entries: [], truncated: false, hasMore: false }),
  record: async (action: () => Promise<void>, options: Record<string, unknown> = {}) => {
    calls.push({ call: 'record', options });
    await action();
    return { entries: [], text: '', truncated: false };
  },
  recordKeys: (keys: string, options: Record<string, unknown> = {}) => {
    calls.push({ call: 'recordKeys', options });
    if (keys === 'boom') return Promise.reject(new Error('bridge gone'));
    return Promise.resolve(recording(keys === 'Tab' ? tabs[tab++ % tabs.length]! : `${keys} said`));
  },
  recordClick: (_point: unknown, options: Record<string, unknown> = {}) => {
    calls.push({ call: 'recordClick', options });
    return Promise.resolve(recording('Clicked'));
  },
  setFocus: () => Promise.resolve(),
};

const speech = speechCaptureTest({
  env: {},
  host: 'host',
  pid: 1,
  ppid: 1,
  clientConfig: () => ({ get: () => Promise.resolve({ value: 'http://bridge' }) }) as never,
  createClient: () => client as never,
  createWalks: createKeyWalks,
  createTestSessions,
  warn: () => {},
});

const test = speech.extend({
  // No browser: nothing has focus.
  // eslint-disable-next-line no-empty-pattern -- Playwright reads the dependencies from the pattern
  page: async ({}, use) => {
    const element = { count: () => Promise.resolve(0), ariaSnapshot: () => Promise.resolve('') };
    await use({ locator: () => ({ last: () => element }) } as never);
  },
});

test.use({
  speechCaptureFocus: false,
  speechCaptureGuard: false,
  speechCaptureAttach: 'off',
  speechCaptureMarkFailures: false,
});
test.beforeEach(() => {
  calls.length = 0;
  tab = 0;
});

test('steps', async ({
  recordKeys,
  recordClick,
  walkKeys,
  walkTo,
  expectWalk,
  sayAtFocus,
  setFocus,
}) => {
  await setFocus();
  await recordKeys(['h', 'h']); // step:press
  await recordClick({ x: 10, y: 20 });
  await walkTo('Tab', { words: 'Save' }); // step:walkTo
  await walkKeys('Tab', { max: 1 });
  await expectWalk('Tab', [{ say: 'Name' }, { say: /save/ }]);
  await sayAtFocus('Insert+Tab said'); // step:sayAtFocus
});

test('a failed walk', async ({ expectWalk }) => {
  test.fail();
  await expectWalk('Tab', [{ say: 'Name' }, { say: 'Cancel' }]); // step:failedWalk
});

test('a press that throws', async ({ recordKeys }) => {
  test.fail();
  await recordKeys('boom'); // step:failedPress
});

test.describe('without steps', () => {
  test.use({ speechCaptureSteps: false });

  test('no steps', async ({ recordKeys, walkTo, setFocus }) => {
    await setFocus();
    await recordKeys('h');
    await walkTo('Tab', 'Save');
  });
});

test.describe('with default timings', () => {
  test.use({ speechCaptureRecordDefaults: { firstWithin: 5000, quietFor: 1500 } });

  test('defaults', async ({ recordKeys, recordClick, walkKeys, speech }) => {
    await recordKeys('h');
    await recordKeys('h', { quietFor: 300, firstWithin: undefined });
    await recordClick({ x: 1, y: 1 });
    await walkKeys('Tab', { max: 2 });
    await speech.record(() => Promise.resolve());
    expect(calls).toEqual([
      { call: 'recordKeys', options: { firstWithin: 5000, quietFor: 1500 } },
      { call: 'recordKeys', options: { firstWithin: 5000, quietFor: 300 } },
      { call: 'recordClick', options: { firstWithin: 5000, quietFor: 1500 } },
      { call: 'recordKeys', options: { firstWithin: 5000, quietFor: 1500 } },
      { call: 'recordKeys', options: { firstWithin: 5000, quietFor: 1500 } },
      { call: 'record', options: {} },
    ]);
  });
});
