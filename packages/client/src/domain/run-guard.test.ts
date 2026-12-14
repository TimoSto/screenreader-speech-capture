import { describe, expect, it } from 'vitest';
import type { DossierDocument, DossierFolder } from './dossier.js';
import {
  dossierFacts,
  judge,
  namesPassword,
  needsRun,
  runBaseUrl,
  runMode,
  type DeclaredRun,
  type GuardedAction,
  type RunFacts,
} from './run-guard.js';

const BASE = 'https://test.shop.example/app/';

const run = (overrides: Partial<DeclaredRun> = {}): DeclaredRun => ({
  baseUrl: BASE,
  mode: 'test-data',
  pageUrl: `${BASE}cart`,
  ...overrides,
});

const facts = (overrides: Partial<RunFacts> = {}): RunFacts => ({
  environmentKind: 'test',
  productionHosts: [],
  workflowReadOnly: false,
  loginHosts: ['login.example'],
  loginPaths: ['/login'],
  approved: true,
  ...overrides,
});

const type: GuardedAction = { kind: 'input', what: 'browser_type', fields: ['Name'] };
const tests: GuardedAction = { kind: 'run-tests' };

const verdict = (action: GuardedAction, r?: DeclaredRun, f?: RunFacts) => {
  const result = judge(action, r, f);
  return result.allow ? 'allow' : `deny: ${result.reason}`;
};

describe('judge: input and test runs, by mode, environment and page', () => {
  const cases: [string, GuardedAction, DeclaredRun | undefined, RunFacts | undefined, RegExp][] = [
    ['test env, approved, on the page', type, run(), facts(), /^allow$/],
    ['tests on an approved test env', tests, run(), facts(), /^allow$/],
    ['no run declared', type, undefined, undefined, /no run is declared/],
    ['tests without a run', tests, undefined, undefined, /no run is declared/],
    ['declared read-only', type, run({ mode: 'read-only' }), facts(), /declared read-only/],
    ['production environment', type, run(), facts({ environmentKind: 'production' }), /production/],
    ['tests on production', tests, run(), facts({ environmentKind: 'production' }), /production/],
    [
      'a host in productionHosts',
      type,
      run(),
      facts({ productionHosts: ['test.shop.example'] }),
      /productionHosts/,
    ],
    ['read-only workflow', type, run(), facts({ workflowReadOnly: true }), /marked read-only/],
    ['no approval', type, run(), facts({ approved: false }), /no approval.*approve https:/],
    ['tests without approval', tests, run(), facts({ approved: false }), /no approval/],
    ['no dossier, approved', type, run(), facts({ environmentKind: undefined }), /^allow$/],
    [
      'a dossier that cannot say',
      type,
      run(),
      facts({ problem: 'the dossier has no valid app "shop"' }),
      /no valid app/,
    ],
    ['page not known yet', type, run({ pageUrl: undefined }), facts(), /snapshot first/],
    [
      'page on another origin',
      type,
      run({ pageUrl: 'https://elsewhere.example/' }),
      facts(),
      /not on the run's/,
    ],
    [
      'page on a login host',
      type,
      run({ pageUrl: 'https://login.example/sso' }),
      facts(),
      /sign-in host/,
    ],
    [
      'page under a login path',
      type,
      run({ pageUrl: `${BASE}login/step-2` }),
      facts(),
      /sign-in page/,
    ],
    [
      'a path that only starts like one',
      type,
      run({ pageUrl: `${BASE}logins` }),
      facts(),
      /^allow$/,
    ],
    [
      'tests ignore the page',
      tests,
      run({ pageUrl: 'https://login.example/' }),
      facts(),
      /^allow$/,
    ],
  ];
  it.each(cases)('%s', (_name, action, r, f, expected) => {
    expect(verdict(action, r, f)).toMatch(expected);
  });
});

describe('judge: denied in every mode', () => {
  const approvedRun = [run(), facts()] as const;
  it.each<[string, GuardedAction, RegExp]>([
    [
      'a password field',
      { kind: 'input', what: 'browser_type', fields: ['Passwort'] },
      /password field/,
    ],
    ['approve', { kind: 'approve' }, /Only a person approves/],
    ['the approvals file', { kind: 'approvals-file' }, /approvals file/],
    ['typed text', { kind: 'typed-text', keys: 'h a l l o' }, /browser_type/],
  ])('%s', (_name, action, expected) => {
    expect(verdict(action, ...approvedRun)).toMatch(expected);
    expect(verdict(action)).toMatch(expected);
  });
});

describe('runMode', () => {
  it('is the lower of the declared mode and the ceiling', () => {
    expect(runMode(run(), facts())).toEqual({ mode: 'test-data', reason: null });
    expect(runMode(run({ mode: 'read-only' }), facts()).mode).toBe('read-only');
    expect(runMode(run(), facts({ approved: false })).mode).toBe('read-only');
  });
});

describe('judge: native presses', () => {
  it.each<[string[], RegExp, RegExp]>([
    [['Tab'], /^allow$/, /^allow$/],
    [['h'], /^allow$/, /^allow$/],
    [['Enter'], /^allow$/, /^allow$/],
    [['Insert+T'], /^allow$/, /^allow$/],
    [['Tab', 'Tab', 'Enter'], /^allow$/, /^allow$/],
    [['h', 'a', 'l'], /browser_type/, /browser_type/],
    [['Shift+h', 'i'], /browser_type/, /browser_type/],
    [['Backspace'], /no run is declared/, /^allow$/],
    [['Ctrl+V'], /no run is declared/, /^allow$/],
    [['del'], /no run is declared/, /^allow$/],
    [['Shift+Insert'], /no run is declared/, /^allow$/],
    [['nonsense'], /^allow$/, /^allow$/],
  ])('%j: without a run %s, in an approved run %s', (keys, withoutRun, inRun) => {
    const press: GuardedAction = { kind: 'press', keys };
    expect(verdict(press)).toMatch(withoutRun);
    expect(verdict(press, run(), facts())).toMatch(inRun);
  });
});

describe('needsRun', () => {
  it('is true for input, test runs and editing presses only', () => {
    expect(needsRun(type)).toBe(true);
    expect(needsRun(tests)).toBe(true);
    expect(needsRun({ kind: 'press', keys: ['Backspace'] })).toBe(true);
    expect(needsRun({ kind: 'press', keys: ['Tab'] })).toBe(false);
    expect(needsRun({ kind: 'press', keys: ['a', 'b'] })).toBe(false);
    expect(needsRun({ kind: 'approve' })).toBe(false);
  });
});

describe('namesPassword', () => {
  it.each(['Password', 'Passwort', 'Kennwort', 'PIN', 'Mot de passe', 'Contraseña'])('%s', (name) =>
    expect(namesPassword(name)).toBe(true),
  );
  it.each(['Name', 'Passenger', 'Spinner', 'E-Mail'])('not %s', (name) =>
    expect(namesPassword(name)).toBe(false),
  );
});

describe('runBaseUrl', () => {
  it('keeps origin and path, drops query and fragment, refuses other schemes', () => {
    expect(runBaseUrl('https://a.example/x/?q=1#f')).toBe('https://a.example/x/');
    expect(runBaseUrl('file:///etc/passwd')).toBeUndefined();
    expect(runBaseUrl('not a url')).toBeUndefined();
  });
});

describe('dossierFacts', () => {
  const documents: DossierDocument[] = [
    {
      kind: 'app',
      path: 'apps/shop/app.md',
      uses: ['company-login'],
      environments: { test: 'test', live: 'production' },
      productionHosts: ['shop.example'],
      loginPaths: ['/login'],
      uiLanguage: undefined,
      destructive: [],
      body: '',
    },
    {
      kind: 'workflow',
      path: 'apps/shop/workflows/browse.md',
      page: 'cart',
      notes: [],
      body: '',
      readOnly: true,
    },
    {
      kind: 'note',
      path: 'shared/company-login.md',
      loginHosts: { 'sso.example': 'sign-in' },
      body: '',
    },
    {
      kind: 'note',
      path: 'shared/other.md',
      loginHosts: { 'other.example': 'not used' },
      body: '',
    },
  ];
  const folder: DossierFolder = { root: '/d', entries: [], documents, problems: [] };
  const ref = { folder: '/d', app: 'shop', environment: 'test' };

  it('takes the environment, the workflow and the login hosts of the notes the app uses', () => {
    expect(dossierFacts(folder, { ...ref, workflow: 'browse' })).toEqual({
      environmentKind: 'test',
      productionHosts: ['shop.example'],
      workflowReadOnly: true,
      loginHosts: ['sso.example'],
      loginPaths: ['/login'],
    });
    expect(dossierFacts(folder, { ...ref, environment: 'live' }).environmentKind).toBe(
      'production',
    );
  });

  it.each([
    [{ ...ref, app: 'nope' }, /no valid app/],
    [{ ...ref, environment: 'nope' }, /no environment/],
    [{ ...ref, workflow: 'nope' }, /no valid workflow/],
  ])('says why it cannot tell: %j', (r, problem) => {
    expect(dossierFacts(folder, r).problem).toMatch(problem);
  });
});
