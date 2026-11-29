import { defineConfig } from 'vitest/config';

// The API e2e tests. Not a project of the root vitest.config.ts: they need `pnpm build` first.
export default defineConfig({
  test: {
    name: 'e2e-api',
    include: ['api/**/*.test.ts'],
    // Every test starts its own bridge process.
    testTimeout: 20_000,
  },
});
