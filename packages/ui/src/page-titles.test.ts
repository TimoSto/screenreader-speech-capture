import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

const pages = readdirSync(fileURLToPath(new URL('./routes', import.meta.url)), {
  recursive: true,
  encoding: 'utf8',
}).filter((file) => /(^|[/\\])\+(page|error)\.svelte$/.test(file));

const titleOf = (file: string) => /<title>([^<]+)<\/title>/.exec(read(`./routes/${file}`))?.[1];

// SvelteKit announces a page change only when the title changes, and a page without a title keeps
// the one of the page before (docs/usage/web-ui.md#accessibility-of-the-ui-itself).
describe('page titles', () => {
  it('finds the pages', () => {
    expect(pages).toContain('+page.svelte');
    expect(pages).toContain('+error.svelte');
  });

  it.each(pages)('routes/%s sets a title', (file) => {
    expect(titleOf(file)).toMatch(/ · Screenreader Speech Capture$/);
  });

  it('gives every page another title', () => {
    expect(new Set(pages.map(titleOf)).size).toBe(pages.length);
  });

  // The browser takes the first title of a document, so one here would win over the page's.
  it('has no title in app.html', () => {
    expect(read('./app.html')).not.toContain('<title');
  });
});
