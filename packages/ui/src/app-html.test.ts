import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { THEME_STORAGE_KEY } from '#lib/adapters/browser-theme-storage.js';
import { DEFAULT_THEME, THEMES } from '#lib/core/theme.js';

const html = readFileSync(new URL('./app.html', import.meta.url), 'utf8');

// The script in app.html runs before the app, so it can't import the themes it applies.
describe('the theme script in app.html', () => {
  it('knows every theme', () => {
    const list = /var themes = \[([^\]]*)\]/.exec(html)?.[1] ?? '';
    const themes = [...list.matchAll(/'([^']+)'/g)].map(([, name]) => name);
    expect(themes).toEqual(THEMES.map(({ value }) => value));
  });

  it('reads the key the choice is saved under, and falls back to the default theme', () => {
    expect(html).toContain(`localStorage.getItem('${THEME_STORAGE_KEY}')`);
    expect(html).toContain(`data-theme="${DEFAULT_THEME}"`);
    expect(html).toContain(`: '${DEFAULT_THEME}'`);
  });
});
