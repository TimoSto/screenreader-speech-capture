// Run by `merge-order.test.ts` through Playwright, not by Vitest: what the order of `mergeTests`
// does to a fixture that overrides `page` (docs/usage/client.md#adding-it-to-an-existing-suite).
// A fake client and a fake innermost `page` stand in for the bridge and the browser.
import { appendFileSync } from 'node:fs';
import { mergeTests, test as base } from '@playwright/test';
import { speechCaptureTest } from '../../src/adapters/in/playwright/fixture.js';
import { createKeyWalks, createTestSessions } from '../../src/main.js';

const log = (line: string): void => appendFileSync(process.env.ORDER_LOG ?? '', `${line}\n`);

const client = {
  startSession: () => Promise.resolve({ id: 1, name: 't', replaced: undefined }),
  endSession: () => Promise.resolve(true),
  sessions: () => Promise.resolve({ sessions: [], current: undefined }),
  getSpeech: () => Promise.resolve({ entries: [], truncated: false, hasMore: false }),
  record: async (action: () => Promise<void>) => {
    await action();
    return { entries: [] };
  },
  setCursor: () => {},
  setFocus: () => {
    log('focus');
    return Promise.resolve();
  },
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

// The innermost `page`: no browser.
const fakePage = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright reads the dependencies from the pattern
  page: async ({}, use) => {
    await use({} as never);
  },
});

// A fixture of the project that overrides `page`, as a sign-in would.
const signsIn = base.extend({
  page: async ({ page }, use) => {
    log('sign-in');
    await use(page);
  },
});

const speechLast = mergeTests(fakePage, signsIn, speech);
const speechFirst = mergeTests(fakePage, speech, signsIn);

speechLast('speech fixture last', ({ page }) => {
  void page;
});
speechFirst('speech fixture first', ({ page }) => {
  void page;
});
