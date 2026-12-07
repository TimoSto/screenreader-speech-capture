import { RuleTester } from 'eslint';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tseslint from 'typescript-eslint';
import { describe, it } from 'vitest';
import { cycleRule } from './cycle-rule.js';

/**
 * `architecture/no-cycle` on the files in test/fixtures/cycle: the linted file's code is given
 * here, the files it imports are read from disk.
 */

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../test/fixtures/cycle');
const fixture = (name: string) => path.join(dir, name);
const cycle = (specifier: string, ...files: string[]) => ({
  messageId: 'cycleFound',
  data: { specifier, cycle: files.map((file) => `test/fixtures/cycle/${file}`).join(' → ') },
});

const tester = new RuleTester({ languageOptions: { parser: tseslint.parser } });

tester.run('architecture/no-cycle', cycleRule, {
  valid: [
    // The files on disk import each other only by type.
    { filename: fixture('t1.ts'), code: "import './t2.js';" },
    { filename: fixture('t1.ts'), code: "import './t3.js';" },
    // import() runs after the modules are set up.
    { filename: fixture('t1.ts'), code: "import './lazy.js';" },
    // The linted file imports by type only.
    { filename: fixture('b.ts'), code: "import type { a } from './a.js';" },
    { filename: fixture('b.ts'), code: "import { type a } from './a.js';" },
    { filename: fixture('b.ts'), code: "export type { a } from './a.js';" },
    { filename: fixture('b.ts'), code: "export const load = () => import('./a.js');" },
    // A diamond is no cycle.
    { filename: fixture('top.ts'), code: "import './left.js';\nimport './right.js';" },
    // Missing files and packages are not followed.
    { filename: fixture('b.ts'), code: "import './missing.js';\nimport 'eslint';" },
  ],
  invalid: [
    {
      filename: fixture('b.ts'),
      code: "import { a } from './a.js';",
      errors: [cycle('./a.js', 'b.ts', 'a.ts', 'b.ts')],
    },
    {
      filename: fixture('c.ts'),
      code: "import './d.js';",
      errors: [cycle('./d.js', 'c.ts', 'd.ts', 'e.ts', 'c.ts')],
    },
    {
      filename: fixture('bottom.ts'),
      code: "import './top.js';",
      errors: [cycle('./top.js', 'bottom.ts', 'top.ts', 'left.ts', 'bottom.ts')],
    },
    {
      filename: fixture('a.ts'),
      code: "import './a.js';",
      errors: [cycle('./a.js', 'a.ts', 'a.ts')],
    },
    // Re-exports and require count, in the linted file and on disk.
    {
      filename: fixture('b.ts'),
      code: "export * from './a.js';",
      errors: [cycle('./a.js', 'b.ts', 'a.ts', 'b.ts')],
    },
    {
      filename: fixture('b.ts'),
      code: "export { a } from './a.js';",
      errors: [cycle('./a.js', 'b.ts', 'a.ts', 'b.ts')],
    },
    {
      filename: fixture('b.ts'),
      code: "require('./a.js');",
      errors: [cycle('./a.js', 'b.ts', 'a.ts', 'b.ts')],
    },
    {
      filename: fixture('x2.ts'),
      code: "import './x1.js';",
      errors: [cycle('./x1.js', 'x2.ts', 'x1.ts', 'x2.ts')],
    },
    {
      filename: fixture('r2.ts'),
      code: "import './r1.js';",
      errors: [cycle('./r1.js', 'r2.ts', 'r1.ts', 'r2.ts')],
    },
  ],
});
