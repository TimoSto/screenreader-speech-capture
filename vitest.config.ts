import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['packages/*/vitest.config.ts', 'tools/*/vitest.config.ts'],
    // Only with `--coverage` (`pnpm test:coverage`, the CI's Test job). A report, not a gate: no
    // thresholds (docs/implementation/development.md#coverage).
    coverage: {
      provider: 'v8',
      include: ['{packages,tools}/*/src/**/*.{ts,mts,cts,js,mjs,svelte}'],
      exclude: [
        '**/*.test.ts',
        '**/*.d.ts',
        'packages/ui/src/test/**',
        // The pages: only the e2e tests load them, and this root config can't parse a Svelte file
        // that no test loaded (its plugin is in the UI's own projects).
        'packages/ui/src/routes/**/*.svelte',
      ],
      reporter: ['text-summary', 'json-summary', 'html'],
      reportsDirectory: 'coverage',
    },
  },
});
