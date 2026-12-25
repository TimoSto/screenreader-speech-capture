import { describe, expect, it } from 'vitest';
import { findProblems } from './markdown.js';

const page = (...lines: string[]): string => ['# Page', ...lines].join('\n');
const messages = (markdown: string): string[] =>
  findProblems(markdown).map(({ line, message }) => `${line}: ${message}`);

describe('headings', () => {
  it('accepts levels that go down one at a time and up by any number', () => {
    expect(messages(page('## A', '### B', '#### C', '## D'))).toEqual([]);
  });

  it('reports a skipped level', () => {
    expect(messages(page('## A', '#### B'))).toEqual(['3: heading level 4 follows level 2']);
  });

  it('wants exactly one level 1 heading, at the start', () => {
    expect(messages('## A')).toEqual(['1: the first heading is not a level 1 heading']);
    expect(messages(page('# B'))).toEqual(['2: a second level 1 heading']);
    expect(messages('text')).toEqual(['1: no heading']);
  });

  it('ignores comments in code blocks, also in a list and with a longer fence', () => {
    expect(messages(page('```bash', '# install', '```'))).toEqual([]);
    expect(messages(page('1. Run', '', '   ```bash', '   # install', '   ```'))).toEqual([]);
    expect(messages(page('````md', '```', '# x', '```', '````', '## A'))).toEqual([]);
  });

  it('reports a code block that hides the rest of the page', () => {
    expect(messages(page('```', '#### A'))).toEqual(['2: a code block never ends']);
  });
});

describe('images', () => {
  it('accepts an alt text, also over several lines', () => {
    expect(messages(page('![The log](log.png)', '<img', '  alt="The log" src="log.png">'))).toEqual(
      [],
    );
  });

  it('reports a missing or empty one', () => {
    expect(
      messages(page('![](a.png)', '![ ][a]', '<img src="a.png">', '<img alt="" src="a.png">')),
    ).toEqual([2, 3, 4, 5].map((line) => `${line}: an image without alt text`));
  });

  it('ignores markup shown as code', () => {
    expect(messages(page('An `<img src="…">` or `![](a.png)`.'))).toEqual([]);
  });
});

describe('diagrams', () => {
  it('accepts a title with a description of one line or a block', () => {
    const diagram = (descr: string): string =>
      page('```mermaid', 'flowchart LR', '  accTitle: Startup', descr, '```');
    expect(messages(diagram('  accDescr: The bridge starts.'))).toEqual([]);
    expect(messages(diagram('  accDescr {\n  The bridge starts.\n  }'))).toEqual([]);
  });

  it('reports what is missing or empty', () => {
    expect(messages(page('```mermaid', 'flowchart LR', '  accTitle:', '```'))).toEqual([
      '2: a diagram without accTitle',
      '2: a diagram without accDescr',
    ]);
  });
});
