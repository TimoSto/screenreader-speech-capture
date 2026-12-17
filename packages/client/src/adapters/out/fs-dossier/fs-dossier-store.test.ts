import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DossierService } from '../../../application/services/dossier-service.js';
import { DossierReadError } from '../../../domain/errors.js';
import { FsDossierStore } from './fs-dossier-store.js';

const APP = '---\ndossier: 1\nenvironments:\n  test: test\n---\n';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'dossier-'));
});
afterEach(() => rm(root, { recursive: true, force: true }));

async function write(files: Record<string, string>) {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
}

/** The problems of a folder with these files, as `file: message`. */
async function problems(files: Record<string, string>) {
  await write(files);
  const report = await new DossierService({ store: new FsDossierStore() }).validate(root);
  return report.problems.map((p) => `${p.file}: ${p.message}`);
}

const ofApp = (frontMatter: string) =>
  problems({ 'apps/shop/app.md': `---\n${frontMatter}\n---\n` });

describe('FsDossierStore', () => {
  it('accepts the smallest dossier, also with a BOM and CRLF line ends', async () => {
    expect(await problems({ 'apps/shop/app.md': `\uFEFF${APP.replaceAll('\n', '\r\n')}` })).toEqual(
      [],
    );
  });

  it('names every missing required field', async () => {
    expect(await problems({ 'apps/shop/app.md': '# Shop' })).toEqual([
      'apps/shop/app.md: missing required field `dossier`',
      'apps/shop/app.md: missing required field `environments`',
    ]);
  });

  it('reports a workflow without a start page', async () => {
    expect(
      await problems({
        'apps/shop/app.md': APP,
        'apps/shop/workflows/order.md': '## Steps\n1. Press Tab.',
      }),
    ).toEqual(['apps/shop/workflows/order.md: missing required field `page`']);
  });

  it('checks loginPaths in app.md and loginHosts in a shared note', async () => {
    expect(
      await problems({
        'apps/shop/app.md': `${APP.slice(0, -4)}loginPaths: [/login, login, //x]\n---\n`,
        'shared/sso.md':
          '---\ndossier: 1\nloginHosts:\n  sso.example: sign-in\n  https://x.example: bad\n---\n',
      }),
    ).toEqual([
      'apps/shop/app.md: `loginPaths.1`: must start with one "/", relative to the base URL',
      'apps/shop/app.md: `loginPaths.2`: must start with one "/", relative to the base URL',
      'shared/sso.md: `loginHosts.https://x.example`: must be a host name, without a scheme or path',
    ]);
  });

  it('reads the restrictions of a shared note and the other apps of a workflow', async () => {
    expect(
      await problems({
        'apps/shop/app.md': APP.replace('1\n', '1\nuses: [shell]\n'),
        'apps/shop/pages/cart.md': '# Cart',
        'apps/shop/workflows/order.md':
          '---\npage: cart\napps: [tasks]\n---\n## Steps\n1. Press Tab.',
        'apps/tasks/app.md': APP,
        'shared/shell.md':
          '---\ndossier: 1\nproductionHosts: [apps.example]\ndestructive: [Log out]\n---\n',
      }),
    ).toEqual([]);
    expect(
      await problems({
        'shared/shell.md': '---\ndossier: 1\nproductionHosts: [https://apps.example]\n---\n',
      }),
    ).toEqual([
      'shared/shell.md: `productionHosts.0`: must be a host name, without a scheme or path',
    ]);
  });

  it('accepts a draft workflow, and only `draft: true`', async () => {
    const files = (draft: string) => ({
      'apps/shop/app.md': APP,
      'apps/shop/pages/cart.md': '# Cart',
      'apps/shop/workflows/order.md': `---\npage: cart\n${draft}\n---\n## Steps\n1. Press Tab.`,
    });
    expect(await problems(files('draft: true'))).toEqual([]);
    expect(await problems(files('draft: false'))).toEqual([
      'apps/shop/workflows/order.md: `draft`: must be true: to accept the workflow, delete the line',
    ]);
  });

  it('reads a glossary: `dossier: 1` and the table of its language', async () => {
    const app = APP.replace('1\n', '1\nuiLanguage: en\n');
    const glossary = '| en | de | where |\n|---|---|---|\n\n## Switching\n\nIn the menu.\n';
    expect(
      await problems({
        'apps/shop/app.md': app,
        'apps/shop/labels/de.md': `---\ndossier: 1\n---\n${glossary}`,
      }),
    ).toEqual([]);
    expect(
      await problems({
        'apps/shop/app.md': app,
        'apps/shop/labels/de.md': `---\nlanguage: de\n---\n${glossary}`,
      }),
    ).toEqual([
      'apps/shop/labels/de.md: missing required field `dossier`',
      'apps/shop/labels/de.md: unknown field `language`',
    ]);
  });

  it('reports a broken note link', async () => {
    expect(await problems({ 'apps/shop/app.md': APP.replace('1\n', '1\nuses: [sso]\n') })).toEqual([
      'apps/shop/app.md: `uses`: there is no note "sso" (shared/sso.md)',
    ]);
  });

  it('refuses unknown fields, so a typo cannot drop a restriction', async () => {
    expect(await ofApp('dossier: 1\nenvironments: {test: test}\ndestuctive: [Delete]')).toEqual([
      'apps/shop/app.md: unknown field `destuctive`',
    ]);
  });

  it('refuses secrets, approvals and base URLs, at any depth', async () => {
    const found = await ofApp(
      'dossier: 1\nenvironments: {test: test}\nbaseUrl: http://x\nextra: {password: x}',
    );
    expect(found).toContainEqual(expect.stringContaining('`baseUrl`: passwords, secrets'));
    expect(found).toContainEqual(expect.stringContaining('`extra.password`: passwords, secrets'));
  });

  it('says what is wrong with a value', async () => {
    expect(await ofApp('dossier: 2\nenvironments: {live: prod}')).toEqual([
      'apps/shop/app.md: `dossier`: must be 1',
      'apps/shop/app.md: `environments.live`: must be test or production',
    ]);
    expect(await ofApp('dossier: 1\nenvironments: {}')).toEqual([
      'apps/shop/app.md: `environments`: needs at least one environment',
    ]);
  });

  it('reports broken YAML and front matter that is not closed', async () => {
    expect(await ofApp('dossier: [1')).toEqual([
      expect.stringContaining('the front matter is not valid YAML'),
    ]);
    expect(await problems({ 'apps/shop/app.md': '---\ndossier: 1\n' })).toEqual([
      'apps/shop/app.md: the front matter is not closed with a "---" line',
    ]);
  });

  it('refuses a note that links notes', async () => {
    expect(await problems({ 'shared/a.md': '---\ndossier: 1\nuses: [b]\n---\n' })).toEqual([
      'shared/a.md: unknown field `uses`',
    ]);
  });

  // Windows needs a privilege to create a link.
  it.skipIf(process.platform === 'win32')('does not follow links', async () => {
    await write({ 'apps/shop/app.md': APP });
    await mkdir(join(root, 'shared'));
    await symlink(join(root, 'apps/shop/app.md'), join(root, 'shared/link.md'));
    expect(await problems({})).toEqual([
      'shared/link.md: symbolic links are not followed: use a real file',
    ]);
  });

  it('rejects when the folder cannot be read', async () => {
    await expect(new FsDossierStore().load(join(root, 'nowhere'))).rejects.toThrow(
      DossierReadError,
    );
  });
});
