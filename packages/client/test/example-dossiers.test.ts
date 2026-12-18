// The example dossiers follow the format: checked with the command the skills use
// (docs/usage/dossiers.md#validate).
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

const manifest = createRequire(import.meta.url).resolve('app-dossier/package.json');
const command = join(dirname(manifest), 'dist/cli.mjs');

it('examples/dossier is valid', async () => {
  const folder = fileURLToPath(new URL('../../../examples/dossier', import.meta.url));
  // Node itself, not the `.bin` shim, which Windows can't start without a shell.
  const { stdout } = await promisify(execFile)(process.execPath, [
    command,
    'validate',
    folder,
    '--json',
  ]);
  expect(JSON.parse(stdout)).toEqual({
    status: 'valid',
    root: folder,
    apps: 3,
    notes: 3,
    problems: [],
    warnings: [],
  });
});
