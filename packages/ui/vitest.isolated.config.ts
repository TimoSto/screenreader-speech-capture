import { defineProject } from 'vitest/config';
import { workerLimit } from '../../vitest.shared.js';
import { mocking, resolve } from './vitest.node.config.js';

// The node tests that can't share a worker with other files.
export default defineProject({
  resolve,
  test: {
    ...workerLimit,
    name: 'ui-isolated',
    environment: 'node',
    include: mocking,
  },
});
