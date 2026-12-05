import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'client',
    // Above the deadline of `eventually` (packages/bridge/test/helpers.ts).
    testTimeout: 20_000,
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
  },
});
