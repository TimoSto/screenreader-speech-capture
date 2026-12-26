// Run by `fixture-steps.test.ts` through Playwright, not by Vitest: the fixture's steps in the report
// (docs/usage/client.md#steps-in-the-report) and its default timings
// (docs/usage/client.md#default-timings). A fake client and a fake `page` stand in for the bridge and
// the browser. A line marked `// step:<name>` is where the test expects a step's location.
import { expect, mergeTests, test as base, type Page } from '@playwright/test';
import { speechCaptureTest } from '../../src/adapters/in/playwright/fixture.js';
import { speechMatchers } from '../../src/adapters/in/playwright/matchers.js';
import { createKeyWalks, createTestSessions } from '../../src/main.js';

const speechExpect = expect.extend(speechMatchers);

/** The options each recording call got, in order. */
const calls: { call: string; options: Record<string, unknown> }[] = [];

/** What the presses of `Tab` say, one after another; `boom` fails. */
const tabs = ['Name, edit', 'Save, button', 'Cancel, button'];
let tab = 0;

/** What an action returns for the fake `record` to hear nothing. */
const SILENT = 'silent';

function recording(text: string) {
  return {
    status: text === '' ? 'no-speech' : 'silent',
    entries: text === '' ? [] : [{ seq: 1, text, timestamp: '2026-01-01T00:00:00.000Z' }],
    utterances: text === '' ? [] : [text],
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
  record: async (action: () => unknown, options: Record<string, unknown> = {}) => {
    calls.push({ call: 'record', options });
    const result = await action();
    const utterances = result === SILENT ? [] : ['Page read'];
    return { result, entries: [], utterances, text: utterances.join(' '), truncated: false };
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

/** A page whose focused element is a textbox named `name`, as far as the fixture reads it. */
function fakePage(name: string) {
  const page = {
    closed: false,
    isClosed: () => page.closed,
    /** Answers with the page and the URL; `down` fails. */
    goto: (url: string) =>
      url === 'down' ? Promise.reject(new Error('net::ERR')) : Promise.resolve(`${name}: ${url}`),
    locator: () => ({
      last: () => ({
        count: () => Promise.resolve(1),
        ariaSnapshot: () => Promise.resolve(`- textbox "${name}"`),
      }),
    }),
  };
  return page;
}

// No browser: the fake `page` is under the fixture's override, as Playwright's own is.
const underneath = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright reads the dependencies from the pattern
  page: async ({}, use) => {
    await use(fakePage('test page') as never);
  },
});
const test = mergeTests(underneath, speech);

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
  page: _page,
  screenReader: { recordKeys, recordClick, walkKeys, walkTo, expectWalk, sayAtFocus, setFocus },
}) => {
  await setFocus();
  await recordKeys(['h', 'h']); // step:press
  await recordClick({ x: 10, y: 20 });
  await walkTo('Tab', { words: 'Save' }); // step:walkTo
  await walkKeys('Tab', { max: 1 });
  await expectWalk('Tab', [{ say: 'Name' }, { key: 'Enter', say: 'Enter said' }, { say: /save/ }]);
  await expectWalk('Tab', []);
  await sayAtFocus('Insert+Tab said'); // step:sayAtFocus
});

test('a failed walk', async ({ screenReader: { expectWalk } }) => {
  test.fail();
  await expectWalk('Tab', [{ say: 'Name' }, { say: 'Cancel' }]); // step:failedWalk
});

test('a press that throws', async ({ screenReader: { recordKeys } }) => {
  test.fail();
  await recordKeys('boom'); // step:failedPress
});

test('page loads', async ({ page: _page, screenReader: { gotoAndListen, recordNavigation } }) => {
  await gotoAndListen('/form'); // step:goto
  await gotoAndListen();
  await gotoAndListen(`data:text/html,${'x'.repeat(200)}`);
  await recordNavigation(() => {}); // step:navigation
});

test('a page that fails to load', async ({ page: _page, screenReader: { gotoAndListen } }) => {
  test.fail();
  await gotoAndListen('down'); // step:failedGoto
});

test('a navigation that throws', async ({ screenReader: { recordNavigation } }) => {
  test.fail();
  await recordNavigation(() => Promise.reject(new Error('no link'))); // step:failedNavigation
});

test('what a page load returns', async ({ page: _page, screenReader }) => {
  const { gotoAndListen, recordNavigation, setFocus } = screenReader;
  const popup = fakePage('popup');
  const other = fakePage('other') as unknown as Page;
  expect(await gotoAndListen('/form')).toMatchObject({
    result: 'test page: /form',
    text: 'Page read',
  });
  expect((await gotoAndListen()).result).toBe('test page: ');
  expect((await gotoAndListen('/x', { page: other })).result).toBe('other: /x');
  await setFocus(popup as unknown as Page);
  expect((await gotoAndListen('/x')).result).toBe('popup: /x');
  popup.closed = true;
  expect((await gotoAndListen('/x')).result).toBe('test page: /x');
  expect((await recordNavigation(() => 7)).result).toBe(7);
});

test('a page load that says nothing', async ({ screenReader: { recordNavigation } }) => {
  const loaded = await recordNavigation(() => SILENT);
  expect(() => speechExpect(loaded).toSay('Form')).toThrow(
    'the navigation said nothing within 5000 ms',
  );
});

test('a page load without a page', async ({ screenReader: { gotoAndListen } }) => {
  test.fail();
  await gotoAndListen('/form'); // step:noPage
});

test.describe('in a hook', () => {
  // Playwright sets `page` up only for the test, after a hook that doesn't ask for it.
  let failure: unknown;
  test.beforeEach(async ({ screenReader }) => {
    failure = await screenReader.gotoAndListen('/form').catch((error: unknown) => error);
  });
  test('a hook without `page`', ({ page: _page }) => {
    expect(String(failure)).toContain('ask for `page` in the test, hook or fixture that calls it');
  });
});

test('without `page` there is nothing to open', async ({ screenReader }) => {
  await expect(screenReader.gotoAndListen('/form')).rejects.toThrow('has no page');
});

for (const [name, quietFor] of [
  ['nvda', 3000],
  ['jaws', 4500],
] as const) {
  test.describe(`page load times with ${name}`, () => {
    // The defaults of key presses must not shorten a page load.
    test.use({
      speechCaptureScreenReader: name,
      speechCaptureRecordDefaults: { firstWithin: 100, quietFor: 100 },
    });
    test(`times of ${name}`, async ({ page, screenReader }) => {
      const { gotoAndListen, recordNavigation } = screenReader;
      await gotoAndListen('/form');
      await recordNavigation(() => {});
      await gotoAndListen('/form', { page, timeout: 60_000, quietFor: undefined });
      await recordNavigation(() => {}, { quietFor: 1000 });
      const times = { firstWithin: 5000, quietFor, timeout: 45_000 };
      expect(calls.map((call) => call.options)).toEqual([
        times,
        times,
        { ...times, timeout: 60_000 },
        { ...times, quietFor: 1000 },
      ]);
    });
  });
}

test.describe('without steps', () => {
  test.use({ speechCaptureSteps: false });

  test('no steps', async ({ page: _page, screenReader }) => {
    const { recordKeys, walkTo, setFocus, gotoAndListen, recordNavigation } = screenReader;
    await setFocus();
    await gotoAndListen('/form');
    await recordNavigation(() => {});
    await recordKeys('h');
    await walkTo('Tab', 'Save');
  });
});

test.describe('with default timings', () => {
  test.use({ speechCaptureRecordDefaults: { firstWithin: 5000, quietFor: 1500 } });

  test('defaults', async ({ screenReader: { recordKeys, recordClick, walkKeys, speech } }) => {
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

const focusedIn = (steps: { focused?: { name: string } | undefined }[]) =>
  steps.map((step) => step.focused?.name);

test("walks report the current page's focused element", async ({ page: _page, screenReader }) => {
  const { walkKeys, setFocus } = screenReader;
  const popup = fakePage('popup');
  const other = fakePage('other') as unknown as Page;
  expect(focusedIn(await walkKeys('Tab', { max: 1 }))).toEqual(['test page']);
  expect(focusedIn(await walkKeys('Tab', { max: 1, page: other }))).toEqual(['other']);
  await setFocus(popup as unknown as Page);
  expect(focusedIn(await walkKeys('Tab', { max: 1 }))).toEqual(['popup']);
  popup.closed = true;
  expect(focusedIn(await walkKeys('Tab', { max: 1 }))).toEqual(['test page']);
});

test('without `page` there is nothing to focus', async ({ screenReader }) => {
  expect(focusedIn(await screenReader.walkKeys('Tab', { max: 1 }))).toEqual([undefined]);
  await expect(screenReader.setFocus()).rejects.toThrow('has no page');
});

// A sign-in that opens a page of its own on top of the fixture's `page`.
test.extend({
  page: async ({ page: _page, screenReader }, use) => {
    const signedIn = fakePage('signed in') as unknown as Page;
    await screenReader.setFocus(signedIn);
    await use(signedIn);
  },
})('a page override that uses screenReader', async ({ page: _page, screenReader }) => {
  expect(focusedIn(await screenReader.walkKeys('Tab', { max: 1 }))).toEqual(['signed in']);
});
