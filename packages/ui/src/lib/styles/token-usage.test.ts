import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../../', import.meta.url));

/** Sizes and radii that have a token (`tokens.css`); others are one-offs and may stay literal. */
const WITH_TOKEN = [
  /(?<![-\w])font-size: (11|12|13|14|16|22)px/,
  /border-radius: (4|8|12|16|28)px/,
];

const components = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((file) =>
  file.endsWith('.svelte'),
);

describe('typography and shape tokens', () => {
  it('finds the components', () => {
    expect(components.length).toBeGreaterThan(20);
  });

  it.each(components)('%s writes no value that has a token', (file) => {
    const lines = readFileSync(path.join(SRC, file), 'utf8').split('\n');
    expect(lines.filter((line) => WITH_TOKEN.some((pattern) => pattern.test(line)))).toEqual([]);
  });
});
