// The example dossiers follow the format: checked with the command the skills use
// (docs/usage/dossiers.md#validate).
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';

const manifest = createRequire(import.meta.url).resolve('app-dossier/package.json');
const command = join(dirname(manifest), 'dist/cli.mjs');

describe('the example dossiers', () => {
  it.each([
    ['examples/dossier', '../../../examples/dossier', 3, 3],
    ['the example of dossier-author', '../skills/dossier-author/assets/dossier', 1, 1],
  ])('%s is valid', async (_name, path, apps, notes) => {
    const folder = fileURLToPath(new URL(path, import.meta.url));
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
      apps,
      notes,
      problems: [],
      warnings: [],
    });
  });
});
