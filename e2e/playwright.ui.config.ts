import { defineConfig, devices } from '@playwright/test';

const ci = Boolean(process.env['CI']);

// The e2e tests of the web UI against the built artifacts (run `pnpm build` first). Every test
// starts its own bridge and UI server (ui/fixtures.ts), so they can run in parallel.
export default defineConfig({
  testDir: 'ui',
  fullyParallel: true,
  forbidOnly: ci,
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
