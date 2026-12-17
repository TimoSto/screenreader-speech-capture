import { defineConfig } from 'vitest/config';
import { sharedWorkers, workerLimit } from '../../vitest.shared.js';

/** The files that call `vi.mock`: each needs a worker of its own (vitest.shared.ts). */
const mocking = ['src/adapters/out/clock/system-clock.test.ts', 'test/route-spec.test.ts'];

// Above the deadline of `eventually` (packages/bridge/test/helpers.ts).
const testTimeout = 20_000;

export default defineConfig({
  test: {
    // Without it `--project client` (the CI's Windows job) matches none of the projects below.
    name: 'client',
    projects: [
      {
        test: {
          ...sharedWorkers,
          name: 'client',
          testTimeout,
          // Not with `exclude`: a project that sets it ignores `--exclude` on the command line, with
          // which the CI's Windows job leaves out the tests that need a browser.
          include: ['src/**/*.test.ts', 'test/**/*.test.ts', ...mocking.map((file) => `!${file}`)],
        },
      },
      {
        test: {
          ...workerLimit,
          name: 'client-isolated',
          testTimeout,
          include: mocking,
        },
      },
    ],
  },
});
