import { test as base, expect } from '@playwright/test';
import { startBridge, type BridgeProcess } from '../support/bridge-process.js';
import { startUiServer } from '../support/ui-server.js';

interface Fixtures {
  /** The built bridge the UI talks to. Never press what sends keys: it types on this machine. */
  bridge: BridgeProcess;
}

/** Tests against the real bridge: `page.goto('./')` opens the UI that talks to `bridge`. */
export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright needs the destructuring pattern.
  bridge: async ({}, use) => {
    const bridge = await startBridge();
    await use(bridge);
    await bridge.stop();
  },
  baseURL: async ({ bridge }, use) => {
    const ui = await startUiServer(bridge.url);
    await use(`${ui.url}/ui/`);
    await ui.stop();
  },
});

export { expect };
