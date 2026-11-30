import { defineConfig, devices } from '@playwright/test';
import type { Options } from './ui/fixtures.js';

const ci = Boolean(process.env['CI']);

// The e2e tests of the web UI against the built artifacts (run `pnpm build` first). Every test
// starts its own bridge and UI server (ui/fixtures.ts), so they can run in parallel.
export default defineConfig<Options>({
  testDir: 'ui',
  fullyParallel: true,
  forbidOnly: ci,
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { trace: 'retain-on-failure' },
  // Every spec runs against both ways the UI is opened (ui/fixtures.ts, `mounted`).
  projects: [
    // What ships: the /ui/ of the bridge's own port.
    { name: 'mounted', use: { ...devices['Desktop Chrome'], mounted: true } },
    // The view from another machine, whose speech log a screen reader can read.
    {
      name: 'standalone',
      use: { ...devices['Desktop Chrome'], mounted: false },
      // About the bridge's own UI only.
      testIgnore: '**/mounted.spec.ts',
    },
  ],
});
