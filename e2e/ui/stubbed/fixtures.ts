import { test as base } from '@playwright/test';
import { startStubBridge, type StubBridge } from '../../support/stub-bridge.js';
import { startUiServer } from '../../support/ui-server.js';

interface Fixtures {
  /** The bridge the UI talks to: it answers what the test scripts. */
  stub: StubBridge;
}

/**
 * Tests against a stubbed bridge: `open(page)` opens a UI server of its own that talks to `stub`.
 * No bridge runs, so what sends keys can be pressed here.
 */
export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright needs the destructuring pattern.
  stub: async ({}, use) => {
    const stub = await startStubBridge();
    await use(stub);
    await stub.stop();
  },
  baseURL: async ({ stub }, use) => {
    const ui = await startUiServer(stub.url);
    await use(`${ui.url}/ui/`);
    await ui.stop();
  },
});

export { expect, open } from '../fixtures.js';
