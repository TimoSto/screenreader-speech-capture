import { defineConfig, devices } from '@playwright/test';
import type { Options } from './ui/fixtures.js';

const ci = Boolean(process.env['CI']);

// The e2e tests of the web UI against the built artifacts (run `pnpm build` first). Every test
// starts its own bridge or stub and UI (ui/fixtures.ts, ui/stubbed/fixtures.ts), so they can run in
// parallel.
export default defineConfig<Options>({
  testDir: 'ui',
  fullyParallel: true,
  forbidOnly: ci,
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { trace: 'retain-on-failure' },
  // Every spec of ui/bridge runs against both ways the UI is opened (ui/fixtures.ts, `mounted`).
  projects: [
    // What ships: the /ui/ of the bridge's own port.
    {
      name: 'mounted',
      testMatch: '**/ui/bridge/*.spec.ts',
      use: { ...devices['Desktop Chrome'], mounted: true },
    },
    // The view from another machine, whose speech log a screen reader can read.
    {
      name: 'standalone',
      testMatch: '**/ui/bridge/*.spec.ts',
      use: { ...devices['Desktop Chrome'], mounted: false },
      // About the bridge's own UI only.
      testIgnore: '**/mounted.spec.ts',
    },
    // The states a real bridge can't produce on demand, in a UI server in front of a stub.
    {
      name: 'stubbed',
      testMatch: '**/ui/stubbed/*.spec.ts',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
