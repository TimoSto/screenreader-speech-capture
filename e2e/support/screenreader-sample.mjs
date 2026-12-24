// Runs random screen reader tests, for a quick check instead of the whole run (e2e/README.md):
// `pnpm e2e:screenreader:sample [count] [playwright options]`, 20 tests if no count is given.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const cli = join(dirname(require.resolve('@playwright/test/package.json')), 'cli.js');
const base = [cli, 'test', '-c', 'playwright.screenreader.config.ts'];

const args = process.argv.slice(2);
const count = /^\d+$/.test(args[0] ?? '') ? Number(args.shift()) : 20;

const list = spawnSync(process.execPath, [...base, '--list', '--reporter=list'], {
  encoding: 'utf8',
});
if (list.status !== 0) {
  process.stderr.write(list.stdout + list.stderr);
  process.exit(1);
}
// A line is "  file:line:column › title". Tests made in a loop share a line and run together.
const tests = [...new Set([...list.stdout.matchAll(/^\s+(\S+:\d+):\d+ › /gm)].map((m) => m[1]))];
for (let i = tests.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  [tests[i], tests[j]] = [tests[j], tests[i]];
}
const picked = tests.slice(0, count).sort();
process.stdout.write(`${picked.length} of ${tests.length} tests:\n  ${picked.join('\n  ')}\n`);

const run = spawnSync(
  process.execPath,
  [...base, ...picked.map((t) => `screenreader/${t}`), ...args],
  {
    stdio: 'inherit',
  },
);
process.exit(run.status ?? 1);
