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
  uiLanguage: undefined,
  destructive: [],
  body: '',
};
const workflow: DossierDocument = {
  kind: 'workflow',
  path: 'apps/shop/workflows/order.md',
  page: 'cart',
  notes: ['shell'],
  apps: [],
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
    expect(check()).toEqual({
      root: '/dossiers',
      apps: 1,
      notes: 1,
      problems: [],
      warnings: [],
    });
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

  it("doesn't take a numbered setup for the steps", () => {
    const setup = '## Setup and reset\n\n1. Add a product to the cart.\n\n';
    const problems = (body: string) => check([], [{ ...workflow, body }]).problems;
    expect(problems(`${setup}## Steps\n\n1. Press Tab.`)).toEqual([]);
    expect(problems(`${setup}## Steps\n\nTo be written.`)).toHaveLength(1);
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

describe('checkDossier with a workflow across apps', () => {
  const tasks: DossierDocument = { ...app, path: 'apps/tasks/app.md', uses: [] };
  const run = (apps: string[], other: DossierDocument[] = [tasks]) =>
    check(
      [folder('apps/tasks'), file('apps/tasks/app.md')],
      [app, ...other, { ...workflow, apps }],
    ).problems.map((p) => p.message);

  it('accepts another app with the same environment', () => {
    expect(run(['tasks'])).toEqual([]);
    expect(
      run(['tasks'], [{ ...tasks, environments: { live: 'production', test: 'test' } }]),
    ).toEqual([]);
  });

  it('reports an app that is not there, and its own', () => {
    expect(run(['wiki'])).toEqual(['`apps`: there is no app "wiki" (apps/wiki/)']);
    expect(run(['shop'])).toEqual([
      '`apps`: "shop" is the app the workflow is in: name only the others',
    ]);
  });

  it('reports apps without a common environment, but not when an app.md is invalid', () => {
    expect(run(['tasks'], [{ ...tasks, environments: { staging: 'test' } }])).toEqual([
      '`apps`: shop, tasks have no environment name in common',
    ]);
    expect(run(['tasks'], [])).toEqual([]);
  });
});

describe('checkDossier with glossaries', () => {
  const shop: DossierDocument = {
    ...app,
    uses: [],
    uiLanguage: 'en',
    destructive: ['Place order'],
    body: 'Orders are placed here.',
  };
  const order: DossierDocument = {
    ...workflow,
    notes: [],
    body: '## Steps\n\n1. Activate "Place\n   order". Type "2026" into "Year" (source: spec "Orders").',
  };
  const glossary = (table: string, more = '\n\n## Switching\n\nThe path starts with /de.') => ({
    kind: 'labels' as const,
    path: 'apps/shop/labels/de.md',
    bodyLine: 1,
    body: `| en | de | where |\n|---|---|---|\n${table}${more}`,
  });
  const full = '| Place order | Bestellen | |\n| Year | Jahr | cart |';
  const run = (labels: DossierDocument, documents: DossierDocument[] = [shop, order]) =>
    checkDossier({
      root: '/d',
      entries: [...entries, folder('apps/shop/labels'), file('apps/shop/labels/de.md')],
      documents: [...documents, labels],
      problems: [],
    });
  const messages = (list: { file: string; message: string }[]) =>
    list.map((p) => `${p.file}: ${p.message}`);

  it('accepts a glossary that covers the steps and the destructive actions', () => {
    const report = run(glossary(full));
    expect(report.problems).toEqual([]);
    expect(report.warnings).toEqual([]);
  });

  it("needs the app's uiLanguage as a language tag, and not as a glossary", () => {
    expect(messages(run(glossary(full), [{ ...shop, uiLanguage: undefined }]).problems)).toEqual([
      "apps/shop/labels/de.md: app.md has no `uiLanguage`: the table's first column needs one",
    ]);
    expect(messages(run(glossary(full), [{ ...shop, uiLanguage: 'English' }]).problems)).toEqual([
      'apps/shop/app.md: `uiLanguage`: "English" is not a language tag, like "en"',
    ]);
    expect(messages(run(glossary(full), [{ ...shop, uiLanguage: 'DE' }]).problems)).toEqual([
      "apps/shop/labels/de.md: de is the app's `uiLanguage`: the files themselves are in it",
    ]);
  });

  it('reports the table, the switching section and what a run would need', () => {
    expect(
      messages(
        run(glossary('| Year | Jahr | cart |\n| Year | Jahr | cart |\n| Save | | basket |', ''))
          .problems,
      ),
    ).toEqual([
      'apps/shop/labels/de.md: needs a "## Switching" section: how a run gets the app into this language',
      'apps/shop/labels/de.md: line 4: "Year" is in the table twice for the same place',
      'apps/shop/labels/de.md: line 5: "basket" is no page or workflow of the app, nor shared/<note>',
      'apps/shop/labels/de.md: the destructive action "Place order" needs a row with its text in this language',
    ]);
  });

  it('wants the header in the languages of the app and the file', () => {
    const wrong = { ...glossary(full), body: '| en | fr | where |\n|---|---|---|\n## Switching' };
    expect(messages(run(wrong).problems)).toEqual([
      "apps/shop/labels/de.md: line 1: the table's header must be | en | de | where |",
      'apps/shop/labels/de.md: the destructive action "Place order" needs a row with its text in this language',
    ]);
  });

  it('warns about a quote in the steps without a row, and a row no file uses', () => {
    const report = run(glossary('| Place order | Bestellen | |\n| Cancel | Abbrechen | |'));
    expect(report.problems).toEqual([]);
    expect(messages(report.warnings)).toEqual([
      'apps/shop/labels/de.md: line 4: "Cancel" appears in no file of the app: renamed or gone?',
      'apps/shop/workflows/order.md: "Year" has no row in labels/de.md',
    ]);
  });

  it('wants a translation of what the notes of the app call destructive', () => {
    const shell: DossierDocument = {
      kind: 'note',
      path: 'shared/shell.md',
      loginHosts: {},
      productionHosts: [],
      destructive: ['Log out'],
      body: '',
    };
    const used = [{ ...shop, uses: ['shell'] }, order, shell];
    expect(messages(run(glossary(full), used).problems)).toEqual([
      'apps/shop/labels/de.md: the destructive action "Log out" needs a row with its text in this language',
    ]);
    const translated = run(glossary(`${full}\n| Log out | Abmelden | |`), used);
    expect([...translated.problems, ...translated.warnings]).toEqual([]);
    expect(run(glossary(full), [shop, order, shell]).problems).toEqual([]);
  });

  it('finds the texts of a workflow across apps in the glossaries of all its apps', () => {
    const tasks: DossierDocument = { ...shop, path: 'apps/tasks/app.md', destructive: [] };
    const across = (body: string): DossierDocument[] => [
      shop,
      tasks,
      { ...order, apps: ['tasks'], body: `## Steps\n\n1. ${body}` },
      { ...glossary('| Due | Fällig | |'), path: 'apps/tasks/labels/de.md' },
    ];
    const report = checkDossier({
      root: '/d',
      entries: [...entries, folder('apps/tasks'), file('apps/tasks/app.md')],
      documents: [
        ...across('Activate "Place order" in "Year". "Due" and "Late" are shown.'),
        glossary(full),
      ],
      problems: [],
    });
    expect(report.problems).toEqual([]);
    // "Due" is used by the shop's workflow, so its row in the tasks' glossary isn't stale.
    expect(messages(report.warnings)).toEqual([
      'apps/shop/workflows/order.md: "Late" has no row in labels/de.md, nor in that of tasks',
    ]);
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
    ['apps/shop/labels/german.md', 'file', /not a language tag/],
  ] as const)('refuses %s (%s)', (path, type, message) => {
    const role = dossierRole({ path, type });
    expect(role.role === 'unexpected' ? role.message : role.role).toMatch(message);
  });

  it('takes a glossary named after its language', () => {
    expect(dossierRole(file('apps/shop/labels/pt-BR.md'))).toEqual({ role: 'labels' });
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
