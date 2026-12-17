import { fileURLToPath } from 'node:url';
import { defineProject } from 'vitest/config';
import { sharedWorkers } from '../../vitest.shared.js';

/** The files that call `vi.mock`: each needs a worker of its own (vitest.shared.ts). */
export const mocking = ['src/lib/server/bridge-route-spec.test.ts'];

// No SvelteKit plugin: it reads the project from the working directory, which is the repo root for
// `pnpm test`. The tested code (`src/lib/server`, the hooks) has no `$app` imports, and
// `$app/env/private` is a stub.
export const resolve = {
  alias: {
    '$app/env/private': fileURLToPath(new URL('./src/test/app-env-private.ts', import.meta.url)),
  },
};

export default defineProject({
  resolve,
  test: {
    ...sharedWorkers,
    name: 'ui',
    environment: 'node',
    include: ['src/**/*.test.ts'],
    exclude: ['src/**/*.svelte.test.ts', 'node_modules/**', ...mocking],
  },
});
