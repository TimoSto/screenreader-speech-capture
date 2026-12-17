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
          include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
          exclude: ['node_modules/**', ...mocking],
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
