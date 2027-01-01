import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { config } from './config.js';
import { installSteps } from './install-steps.js';

const repoFile = (path: string) =>
  readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

/** GitHub's anchor of a heading, for the plain headings linked here. */
const anchorOf = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^\w\- ]/g, '')
    .replaceAll(' ', '-');

describe('installSteps', () => {
  it.each(config.packages)('names the exact version of the $scope', (pkg) => {
    expect(installSteps(pkg, '1.3.0')).toContain(`npm i -g ${pkg.name}@1.3.0\n`);
  });

  it('installs the client as a dev dependency of a test project', () => {
    const client = config.packages.find((p) => p.scope === 'client')!;
    expect(installSteps(client, '1.3.0')).toContain(`npm i -D ${client.name}@1.3.0\n`);
  });

  it.each(config.packages)('links only to existing docs and headings ($scope)', (pkg) => {
    const links = [
      ...installSteps(pkg, '1.3.0')!.matchAll(/\/blob\/main\/([^)#]+)(?:#([^)]+))?\)/g),
    ];
    expect(links.length).toBeGreaterThan(0);
    for (const [, path, anchor] of links) {
      const headings = [...repoFile(path!).matchAll(/^#+ (.+)$/gm)].map((m) => anchorOf(m[1]!));
      if (anchor !== undefined) expect(headings).toContain(anchor);
    }
  });

  it('has nothing to say about an unknown package', () => {
    expect(installSteps({ scope: 'other', name: 'other' }, '1.3.0')).toBeNull();
  });
});
