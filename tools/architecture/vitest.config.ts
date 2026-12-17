import { defineProject } from 'vitest/config';
import { sharedWorkers } from '../../vitest.shared.js';

export default defineProject({
  test: {
    ...sharedWorkers,
    name: 'architecture',
    include: ['src/**/*.test.ts'],
  },
});
