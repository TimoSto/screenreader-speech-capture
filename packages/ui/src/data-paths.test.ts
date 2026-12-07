import { readdirSync } from 'node:fs';
import { dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { UI_BASE_PATH, UI_DATA_PATHS } from '@screenreader-speech-capture/shared';
import { describe, expect, it } from 'vitest';

const endpoints = readdirSync(fileURLToPath(new URL('./routes', import.meta.url)), {
  recursive: true,
  encoding: 'utf8',
}).filter((file) => /(^|[/\\])\+server\.ts$/.test(file));

/** The path the bridge sees for an endpoint's folder under `routes/`. */
const pathOf = (file: string) => `${UI_BASE_PATH}/${dirname(file).split(sep).join('/')}`;

// The bridge refuses cross-site reads only on the UI's data paths; an endpoint elsewhere would get
// a page's rules (docs/usage/security.md#host-and-origin).
describe('UI_DATA_PATHS', () => {
  it('finds the endpoints', () => {
    expect(endpoints.length).toBeGreaterThan(0);
  });

  it.each(endpoints)('covers routes/%s', (file) => {
    const path = pathOf(file);
    expect(UI_DATA_PATHS.some((base) => path === base || path.startsWith(`${base}/`))).toBe(true);
  });
});
