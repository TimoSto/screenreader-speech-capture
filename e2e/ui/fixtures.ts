import { test as base, expect, type Page } from '@playwright/test';
import { startBridge, type BridgeOptions, type BridgeProcess } from '../support/bridge-process.js';
import { startUiServer } from '../support/ui-server.js';

interface Options {
  /** How the test's bridge starts: more flags, a config file. Set it with `test.use`. */
  bridgeOptions: BridgeOptions;
  /**
   * Whether the UI is the one the bridge mounts on its own port, which hides the log from a page
   * opened on this machine. By default it is a UI server of its own.
   */
  mounted: boolean;
}

interface Fixtures {
  /** The built bridge the UI talks to. Never press what sends keys: it types on this machine. */
  bridge: BridgeProcess;
  /** Restarts the bridge on its HTTP port, so the UI finds it again, and returns the new one. */
  restartBridge: () => Promise<BridgeProcess>;
}

/** Tests against the real bridge: `page.goto('./')` opens the UI that talks to `bridge`. */
export const test = base.extend<Options & Fixtures>({
  bridgeOptions: [{}, { option: true }],
  mounted: [false, { option: true }],
  bridge: async ({ bridgeOptions }, use) => {
    const bridge = await startBridge(bridgeOptions);
    await use(bridge);
    await bridge.stop();
  },
  restartBridge: async ({ bridge }, use) => {
    let latest = bridge;
    await use(async () => (latest = await latest.restart({ keepHttpPort: true })));
    if (latest !== bridge) await latest.stop();
  },
  baseURL: async ({ bridge, mounted }, use) => {
    if (mounted) {
      await use(`${bridge.url}/ui/`);
      return;
    }
    const ui = await startUiServer(bridge.url);
    await use(`${ui.url}/ui/`);
    await ui.stop();
  },
});

/**
 * Opens a page of the UI and waits until it answers to input: the server renders it first, and what
 * is clicked before the app has started is lost. The app marks `<html>` once it has.
 */
export async function open(page: Page, path = './'): Promise<void> {
  await page.goto(path);
  await expect(page.locator('html')).toHaveAttribute('data-icons-ready');
}

export { expect };
