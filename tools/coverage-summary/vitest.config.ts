import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'coverage-summary',
    include: ['src/**/*.test.ts'],
  },
});
