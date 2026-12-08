// A type in `domain/` must be used by the domain or by an in-port; one that only carries a call
// across a driven port belongs to that port
// (docs/implementation/decisions.md#the-clients-ports-own-their-messages).
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const src = path.join(import.meta.dirname, '../src');

function sources(folder: string): Map<string, string> {
  const dir = path.join(src, folder);
  return new Map(
    readdirSync(dir)
      .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
      .map((name) => [`${folder}/${name}`, readFileSync(path.join(dir, name), 'utf8')]),
  );
}

const uses = (text: string, name: string) =>
  text.match(new RegExp(`\\b${name}\\b`, 'g'))?.length ?? 0;

describe('domain types', () => {
  it('are used by the domain or an in-port', () => {
    const domain = sources('domain');
    const inPorts = [...sources('application/ports/in').values()];
    const misplaced: string[] = [];
    for (const [file, text] of domain) {
      for (const [, name] of text.matchAll(/^export (?:interface|type) (\w+)/gm)) {
        const used =
          uses(text, name!) > 1 ||
          [...domain].some(([other, t]) => other !== file && uses(t, name!) > 0) ||
          inPorts.some((t) => uses(t, name!) > 0);
        if (!used) misplaced.push(`${file}: ${name}`);
      }
    }
    // Move each to the driven port that uses it.
    expect(misplaced).toEqual([]);
  });
});
