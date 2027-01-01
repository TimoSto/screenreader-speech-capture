// The marketplace names an exact version of app-dossier, so that installing it from a release tag
// gives one fixed set of skills (docs/usage/compatibility.md#the-agent-skills).
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';

const json = async (path: string): Promise<unknown> =>
  JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));

it('pins app-dossier to the version the client is tested with', async () => {
  const { plugins } = (await json('../../../.claude-plugin/marketplace.json')) as {
    plugins: { name: string; source: unknown }[];
  };
  const { devDependencies } = (await json('../package.json')) as {
    devDependencies: Record<string, string>;
  };
  expect(plugins.find(({ name }) => name === 'app-dossier')?.source).toEqual({
    source: 'npm',
    package: 'app-dossier',
    version: devDependencies['app-dossier'],
  });
});
