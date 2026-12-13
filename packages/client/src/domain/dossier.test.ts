import { describe, expect, it } from 'vitest';
import {
  checkDossier,
  dossierRole,
  hasSteps,
  type DossierDocument,
  type DossierEntry,
} from './dossier.js';

const file = (path: string): DossierEntry => ({ path, type: 'file' });
const folder = (path: string): DossierEntry => ({ path, type: 'directory' });

const app: DossierDocument = {
  kind: 'app',
  path: 'apps/shop/app.md',
  uses: ['shell'],
  environments: { test: 'test' },
  productionHosts: [],
  loginPaths: [],
};
const workflow: DossierDocument = {
  kind: 'workflow',
  path: 'apps/shop/workflows/order.md',
  page: 'cart',
  notes: ['shell'],
  body: '## Steps\n\n1. Press Tab.',
  readOnly: false,
};
const entries = [
  folder('apps'),
  folder('apps/shop'),
  file('apps/shop/app.md'),
  folder('apps/shop/pages'),
  file('apps/shop/pages/cart.md'),
  folder('apps/shop/workflows'),
  file('apps/shop/workflows/order.md'),
  folder('shared'),
  file('shared/shell.md'),
];

const check = (more: DossierEntry[] = [], documents: DossierDocument[] = [app, workflow]) =>
  checkDossier({ root: '/dossiers', entries: [...entries, ...more], documents, problems: [] });

describe('checkDossier', () => {
  it('accepts dossiers whose links resolve, and counts apps and notes', () => {
    expect(check()).toEqual({ root: '/dossiers', apps: 1, notes: 1, problems: [] });
  });

  it('reports a note or page that a link names but that is not there', () => {
    const problems = check(
      [],
      [
        { ...app, uses: ['gone'] },
        { ...workflow, page: 'checkout', notes: ['picker'] },
      ],
    ).problems.map((p) => p.message);
    expect(problems).toEqual([
      '`uses`: there is no note "gone" (shared/gone.md)',
      '`notes`: there is no note "picker" (shared/picker.md)',
      '`page`: there is no page "checkout" (apps/shop/pages/checkout.md)',
    ]);
  });

  it('reports a workflow without a numbered step', () => {
    expect(check([], [{ ...workflow, body: '## Steps\n\nTo be written.' }]).problems).toEqual([
      {
        file: 'apps/shop/workflows/order.md',
        message: 'needs a "## Steps" section with at least one numbered step',
      },
    ]);
  });

  it('reports an app without app.md', () => {
    expect(check([folder('apps/wiki')]).problems).toEqual([
      { file: 'apps/wiki/app.md', message: 'missing: every app folder needs an app.md' },
    ]);
  });

  it('reports a folder that holds no dossiers', () => {
    const report = checkDossier({ root: '/x', entries: [], documents: [], problems: [] });
    expect(report.problems).toMatchObject([{ file: '.' }]);
  });
});

describe('dossierRole', () => {
  it.each([
    ['apps/shop/runs', 'directory', /kept locally/],
    ['apps/shop/workflow', 'directory', /expected app.md/],
    ['apps/shop/checkout.md', 'file', /expected app.md/],
    ['apps/shop/pages/old', 'directory', /only markdown files/],
    ['apps/Shop', 'directory', /kebab-case/],
    ['shared/Date Picker.md', 'file', /kebab-case/],
    ['shared/forms', 'directory', /can't be in folders/],
    ['shared/shell.md', 'symlink', /symbolic links/],
  ] as const)('refuses %s (%s)', (path, type, message) => {
    const role = dossierRole({ path, type });
    expect(role.role === 'unexpected' ? role.message : role.role).toMatch(message);
  });

  it('ignores files that are not markdown', () => {
    expect(dossierRole(file('apps/shop/pages/cart.png'))).toEqual({ role: 'ignored' });
    expect(dossierRole(file('apps/README.txt'))).toEqual({ role: 'ignored' });
  });
});

describe('hasSteps', () => {
  it('wants a numbered item under "## Steps"', () => {
    expect(hasSteps('## Steps\n### Setup\n1) Press Tab.')).toBe(true);
    expect(hasSteps('## Steps\n## Pass criteria\n1. All read.')).toBe(false);
    expect(hasSteps('## Steps\n```\n1. an example\n```')).toBe(false);
    expect(hasSteps('1. Press Tab.')).toBe(false);
  });
});
