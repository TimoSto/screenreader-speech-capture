// The speech fixture next to a suite's own fixtures
// (docs/usage/client.md#adding-it-to-an-existing-suite).
import { mergeTests } from '@playwright/test';
// The client's `expect` is Playwright's with the speech matchers (`toSay`, `toSayInOrder`). With an
// `expect` of your own, combine them with `mergeExpects`.
import { expect, test as speechTest } from '@screenreader-speech-capture/client/playwright';
import { test as appTest } from './app-fixtures.js';

const test = mergeTests(speechTest, appTest).extend({
  app: async ({ app, screenReader: { speech } }, use) => {
    // What the sign-in made the screen reader say must not satisfy the test's first assertion.
    await speech.record(() => {}, { firstWithin: 5000, quietFor: 3000, timeout: 45_000 });
    await use(app);
  },
});

// Signing in and waiting for its speech to pause takes part of the test's time.
test.setTimeout(90_000);

test('a control behind the sign-in is announced', async ({ app, screenReader: { speech } }) => {
  const focused = await speech.record(() => app.newOrder.focus());
  expect(focused).toSay({ words: 'New order' });
});
