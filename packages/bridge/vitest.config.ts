import { defineProject } from 'vitest/config';
import { sharedWorkers } from '../../vitest.shared.js';

export default defineProject({
  test: {
    ...sharedWorkers,
    name: 'bridge',
    // Above the deadline of `eventually` (packages/bridge/test/helpers.ts).
    testTimeout: 20_000,
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
  },
});
