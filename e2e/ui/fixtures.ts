import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { startBridge, type BridgeOptions, type BridgeProcess } from '../support/bridge-process.js';
import { startUiServer } from '../support/ui-server.js';

export interface Options {
  /** How the test's bridge starts: more flags, a config file. Set it with `test.use`. */
  bridgeOptions: BridgeOptions;
  /**
   * Which UI the test opens, set by its project: the one the bridge mounts on its own port, or a
   * UI server of its own. The bridge's UI hides the speech from the screen reader on a page opened
   * on its machine, as every test's is; a UI server of its own shows it as another machine sees it.
   */
  mounted: boolean;
}

/** The rows of the speech log, wherever they are in the accessibility tree. */
export interface SpeechLog {
  /** The table's rows, the header's included. */
  readonly rows: Locator;
  /** The cell with the name `text`. */
  cell(text: string, options?: { exact?: boolean }): Locator;
  /** What shows while there is no speech. */
  readonly empty: Locator;
}

interface Fixtures {
  /** The built bridge the UI talks to. Never press what sends keys: it types on this machine. */
  bridge: BridgeProcess;
  /** Restarts the bridge on its HTTP port, so the UI finds it again, and returns the new one. */
  restartBridge: () => Promise<BridgeProcess>;
  /** The monitor's speech log. Without `mounted` it has to be a region a screen reader finds. */
  speechLog: SpeechLog;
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
  speechLog: async ({ page, mounted }, use) => {
    // Hidden from the screen reader, the log is no region, and role locators have to look for it.
    const log = mounted ? page : page.getByRole('region', { name: 'Speech log' });
    const hidden = { includeHidden: mounted };
    const table = log.getByRole('table', { name: 'Speech', ...hidden });
    await use({
      rows: table.getByRole('row', hidden),
      cell: (name, options) => table.getByRole('cell', { name, ...options, ...hidden }),
      empty: log.getByText('No speech yet'),
    });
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
