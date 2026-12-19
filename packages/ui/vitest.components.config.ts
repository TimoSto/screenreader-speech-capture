import { svelte } from '@sveltejs/vite-plugin-svelte';
import { playwright } from '@vitest/browser-playwright';
import { fileURLToPath } from 'node:url';
import { defineProject } from 'vitest/config';
import { browserWorkerLimit } from '../../vitest.shared.js';

// Component tests run in real Chromium (Vitest browser mode), because the components use
// `@material/web` custom elements, which jsdom and happy-dom don't run faithfully.
// Needs the browser once: `pnpm exec playwright install chromium`.
export default defineProject({
  plugins: [svelte({ compilerOptions: { runes: true } })],
  // SvelteKit's runtime isn't loaded here, so `$app/paths` and `$app/navigation` are stubs.
  resolve: {
    alias: [
      {
        find: '$app/paths',
        replacement: fileURLToPath(new URL('./src/test/app-paths.ts', import.meta.url)),
      },
      {
        find: '$app/navigation',
        replacement: fileURLToPath(new URL('./src/test/app-navigation.ts', import.meta.url)),
      },
    ],
  },
  // Files stay isolated: they share the page's document and custom elements otherwise.
  test: {
    ...browserWorkerLimit,
    name: 'ui-components',
    // After the node tests, not beside them: both at once load every core.
    sequence: { groupOrder: 1 },
    include: ['src/**/*.svelte.test.ts'],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }],
    },
  },
});
