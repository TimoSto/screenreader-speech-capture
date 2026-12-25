import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { findProblems } from './markdown.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));

/** The pages written for people. Not the agent skills, the example dossiers and CLAUDE.md. */
const pages = globSync(
  [
    '*.md',
    'docs/**/*.md',
    'e2e/README.md',
    'examples/*/README.md',
    'packages/{bridge,client}/README.md',
  ],
  { cwd: root },
)
  .map((page) => page.replaceAll('\\', '/'))
  .filter((page) => page !== 'CLAUDE.md')
  .sort();

describe('the documentation (ACCESSIBILITY.md#what-we-do)', () => {
  it('finds the pages', () => {
    expect(pages).toEqual(
      expect.arrayContaining(['README.md', 'ACCESSIBILITY.md', 'docs/usage/flows/agents.md']),
    );
  });

  it.each(pages)('%s has ordered headings, alt texts and described diagrams', (page) => {
    const problems = findProblems(readFileSync(`${root}${page}`, 'utf8'));
    expect(problems.map(({ line, message }) => `${page}:${line}: ${message}`)).toEqual([]);
  });
});
