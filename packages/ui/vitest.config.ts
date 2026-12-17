import { defineConfig } from 'vitest/config';

// The UI's Vitest projects: pure logic and the BFF in node (the files that call `vi.mock` isolated),
// components in real Chromium. This file lists all, so Vitest started inside `packages/ui` (for
// example by an IDE) runs any of them.
export default defineConfig({
  test: {
    name: 'ui',
    projects: ['vitest.node.config.ts', 'vitest.isolated.config.ts', 'vitest.components.config.ts'],
  },
});
