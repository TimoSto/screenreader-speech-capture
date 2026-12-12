import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// An install copies only the plugin folder, so a link that leaves it is broken there.
const root = fileURLToPath(new URL('../skills', import.meta.url));

const prose = (markdown: string) => markdown.replace(/^```.*?^```/gms, '');

/** The ids GitHub gives the headings. */
const anchors = (markdown: string) =>
  [...prose(markdown).matchAll(/^#{1,6} (.+)$/gm)].map(([, heading]) =>
    heading!
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, '')
      .replaceAll(' ', '-'),
  );

describe('the skill plugin', () => {
  it('has only links that resolve inside it', async () => {
    const files = (await readdir(root, { recursive: true })).filter((file) => file.endsWith('.md'));
    const broken: string[] = [];
    let links = 0;
    for (const file of files) {
      const path = join(root, file);
      const markdown = prose(await readFile(path, 'utf8'));
      for (const [, link] of markdown.matchAll(/\]\((?!https?:)([^)\s]+)\)/g)) {
        links += 1;
        const [target, anchor] = link!.split('#');
        const to = target ? resolve(dirname(path), target) : path;
        const content = await readFile(to, 'utf8').catch(() => undefined);
        const inside = !relative(root, to).startsWith('..');
        if (content === undefined || !inside || (anchor && !anchors(content).includes(anchor))) {
          broken.push(`${file}: ${link}`);
        }
      }
    }
    expect(broken).toEqual([]);
    expect(links).toBeGreaterThan(0);
  });
});
