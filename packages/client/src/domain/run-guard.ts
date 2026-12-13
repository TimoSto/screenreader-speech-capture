// The run guard's rules (docs/usage/agents.md#run-modes): which mode a skill's run gets, and which
// tool calls that mode allows. The hook that applies them sees calls, not their effect, so it
// guards what it can tell for certain: text input, the sign-in, self-approval.
import { parseKeyChord } from '@screenreader-speech-capture/shared/rules';
import type { DossierFolder, EnvironmentKind } from './dossier.js';

export const RUN_MODES = ['read-only', 'test-data'] as const;

/** `read-only`: everything but text input. `test-data`: input too. */
export type RunMode = (typeof RUN_MODES)[number];

/** Where a dossier run is in its dossier. */
export interface DossierRef {
  /** The absolute path of the dossier folder. */
  folder: string;
  app: string;
  environment: string;
  /** None for an exploration. */
  workflow?: string | undefined;
}

/** A declared run: what the skill said, and where the page is now. */
export interface DeclaredRun {
  /** The base URL the run tests, without query and fragment. */
  baseUrl: string;
  /** The mode the skill asked for; the guard may lower it. */
  mode: RunMode;
  dossier?: DossierRef | undefined;
  /** The page URL of the last Playwright MCP response that had one. */
  pageUrl?: string | undefined;
}

/** What the dossier and the approvals say about a run. */
export interface RunFacts {
  /** `undefined` without a dossier. */
  environmentKind?: EnvironmentKind | undefined;
  productionHosts: readonly string[];
  workflowReadOnly: boolean;
  loginHosts: readonly string[];
  loginPaths: readonly string[];
  /** Whether a person approved `test-data` for the run's origin. */
  approved: boolean;
  /** Why the dossier can't say: the run then stays read-only. */
  problem?: string | undefined;
}

/** A tool call the guard decides on. Everything else passes untouched. */
export type GuardedAction =
  /** Text input or a change of a value: needs `test-data` on the run's own page. */
  | { kind: 'input'; what: string; fields: readonly string[] }
  /** Several printable keys in one native `press`: text belongs in `browser_type`. */
  | { kind: 'typed-text'; keys: string }
  /** A native key press, one argument per chord: `judge` tells editing and typing apart. */
  | { kind: 'press'; keys: readonly string[] }
  | { kind: 'approve' }
  | { kind: 'approvals-file' }
  /** A Playwright test run: needs `test-data` for the run's origin. */
  | { kind: 'run-tests' };

export type Verdict = { allow: true } | { allow: false; reason: string };

export interface Ceiling {
  mode: RunMode;
  /** Why it is `read-only`; `null` for `test-data`. */
  reason: string | null;
}

const allow: Verdict = { allow: true };
const deny = (reason: string): Verdict => ({ allow: false, reason });

/** A Claude Code session id: letters, digits, `_` and `-`. */
const SESSION_ID = /^[A-Za-z0-9_-]{1,128}$/;

export function isClaudeSession(id: string): boolean {
  return SESSION_ID.test(id);
}

/** `url` without query and fragment, or `undefined` if it isn't an http(s) URL. */
export function runBaseUrl(url: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
  return `${parsed.origin}${parsed.pathname}`;
}

/** The origin of an http(s) URL, as approvals key it, or `undefined`. */
export function originOf(url: string): string | undefined {
  const base = runBaseUrl(url);
  return base === undefined ? undefined : new URL(base).origin;
}

/** Field names that say they hold a password, in the languages the skills meet. A backstop. */
const PASSWORD =
  /pass\s?word|passwort|kennwort|passwd|\bpwd\b|\bpin\b|mot de passe|contrase[ñn]a|senha|wachtwoord|l[öo]senord|has[łl]o|парол/i;

export function namesPassword(field: string): boolean {
  return PASSWORD.test(field);
}

/** Keys that delete or paste text. */
const EDITING = new Set(['backspace', 'delete', 'control+v', 'control+x', 'shift+insert']);

/**
 * What a native `press` of `keys` (one argument per chord) is to the guard: text typed key by key
 * (several letters or digits), editing, or nothing it guards. Unknown keys pass: the CLI refuses
 * them itself.
 */
function pressAction(keys: readonly string[]): GuardedAction | undefined {
  let printable = 0;
  for (const key of keys) {
    const parsed = parseKeyChord(key);
    if (!parsed.ok) return undefined;
    const { modifiers, key: last } = parsed.chord;
    const chord = [...modifiers, last].join('+');
    if (EDITING.has(chord)) return { kind: 'input', what: `press ${key}`, fields: [] };
    const plain = modifiers.every((m) => m === 'shift');
    if (plain && /^[a-z0-9]$/.test(last)) printable++;
  }
  return printable > 1 ? { kind: 'typed-text', keys: keys.join(' ') } : undefined;
}

/** What a run without a dossier knows: nothing that restricts it. */
export const NO_DOSSIER_FACTS: Omit<RunFacts, 'approved'> = {
  productionHosts: [],
  workflowReadOnly: false,
  loginHosts: [],
  loginPaths: [],
};

/** The facts of a run whose dossier can't say, and why: the run is then read-only. */
export function unknownFacts(problem: string): Omit<RunFacts, 'approved'> {
  return { ...NO_DOSSIER_FACTS, problem };
}

/** Whether `judge` needs the run and its facts to decide on `action`. */
export function needsRun(action: GuardedAction): boolean {
  if (action.kind === 'press') {
    const classified = pressAction(action.keys);
    return classified !== undefined && needsRun(classified);
  }
  return action.kind === 'input' || action.kind === 'run-tests';
}

/** What the dossier says about `ref`, or why it can't say. */
export function dossierFacts(folder: DossierFolder, ref: DossierRef): Omit<RunFacts, 'approved'> {
  const none = unknownFacts;
  const app = folder.documents.find((d) => d.kind === 'app' && d.path === `apps/${ref.app}/app.md`);
  if (app?.kind !== 'app') return none(`the dossier has no valid app "${ref.app}"`);
  const environmentKind = app.environments[ref.environment];
  if (environmentKind === undefined) {
    return none(`the app "${ref.app}" has no environment "${ref.environment}"`);
  }
  let workflowReadOnly = false;
  if (ref.workflow !== undefined) {
    const path = `apps/${ref.app}/workflows/${ref.workflow}.md`;
    const workflow = folder.documents.find((d) => d.kind === 'workflow' && d.path === path);
    if (workflow?.kind !== 'workflow') {
      return none(`the app "${ref.app}" has no valid workflow "${ref.workflow}"`);
    }
    workflowReadOnly = workflow.readOnly;
  }
  const notes = new Set(app.uses.map((name) => `shared/${name}.md`));
  const loginHosts = folder.documents.flatMap((d) =>
    d.kind === 'note' && notes.has(d.path) ? Object.keys(d.loginHosts) : [],
  );
  return {
    environmentKind,
    productionHosts: app.productionHosts,
    workflowReadOnly,
    loginHosts,
    loginPaths: app.loginPaths,
  };
}

/** The highest mode `run` may get, whatever it asked for. */
export function runCeiling(run: DeclaredRun, facts: RunFacts): Ceiling {
  const readOnly = (reason: string): Ceiling => ({ mode: 'read-only', reason });
  if (facts.problem !== undefined) return readOnly(facts.problem);
  const { host, origin } = new URL(run.baseUrl);
  if (facts.environmentKind === 'production') return readOnly('the environment is production');
  if (facts.productionHosts.includes(host.toLowerCase())) {
    return readOnly(`${host} is one of the app's productionHosts`);
  }
  if (facts.workflowReadOnly) return readOnly('the workflow is marked read-only');
  if (!facts.approved) {
    return readOnly(
      `${origin} has no approval: a person runs "screenreader-speech-capture-client approve ${origin}"`,
    );
  }
  return { mode: 'test-data', reason: null };
}

/** The mode `run` gets: the lower of what it asked for and its ceiling. */
export function runMode(run: DeclaredRun, facts: RunFacts): Ceiling {
  if (run.mode === 'read-only')
    return { mode: 'read-only', reason: 'the run was declared read-only' };
  return runCeiling(run, facts);
}

/** Why input on `pageUrl` isn't the run's to make, or `undefined` if it is. */
function pageProblem(run: DeclaredRun, facts: RunFacts): string | undefined {
  if (run.pageUrl === undefined) {
    return 'the page is not known yet: take a Playwright MCP snapshot first';
  }
  const page = new URL(run.pageUrl);
  const base = new URL(run.baseUrl);
  const host = page.hostname.toLowerCase();
  if (facts.loginHosts.includes(host) || facts.loginHosts.includes(page.host.toLowerCase())) {
    return `${page.host} is a sign-in host: signing in is the user's job`;
  }
  if (page.origin !== base.origin) {
    return `the page is on ${page.origin}, not on the run's ${base.origin}`;
  }
  const root = base.pathname.replace(/\/+$/, '');
  for (const loginPath of facts.loginPaths) {
    const path = `${root}${loginPath}`.replace(/\/+$/, '');
    if (page.pathname === path || page.pathname.startsWith(`${path}/`)) {
      return `${page.pathname} is a sign-in page (loginPaths): signing in is the user's job`;
    }
  }
  return undefined;
}

/**
 * Whether `action` may run. `run` is `undefined` when none is declared; `facts` is needed only for
 * input and test runs.
 */
export function judge(
  action: GuardedAction,
  run: DeclaredRun | undefined,
  facts: RunFacts | undefined,
): Verdict {
  switch (action.kind) {
    case 'press': {
      const classified = pressAction(action.keys);
      return classified === undefined ? allow : judge(classified, run, facts);
    }
    case 'approve':
      return deny('Only a person approves a run: they run "approve" in their own terminal.');
    case 'approvals-file':
      return deny("The approvals file is the user's: only the approve command changes it.");
    case 'typed-text':
      return deny(
        `"press ${action.keys}" types text natively, where the guard can't see the field. ` +
          'Type with Playwright MCP browser_type, or press one key per call.',
      );
    case 'input': {
      const password = action.fields.find(namesPassword);
      if (password !== undefined) {
        return deny(`"${password}" looks like a password field: signing in is the user's job.`);
      }
      return modeVerdict(action.what, run, facts, true);
    }
    case 'run-tests':
      return modeVerdict('Running Playwright tests', run, facts, false);
  }
}

function modeVerdict(
  what: string,
  run: DeclaredRun | undefined,
  facts: RunFacts | undefined,
  onPage: boolean,
): Verdict {
  const blocked = (why: string) =>
    deny(`${what} needs the test-data mode, but this run is read-only: ${why}.`);
  if (run === undefined || facts === undefined) {
    return blocked('no run is declared ("guard declare")');
  }
  const mode = runMode(run, facts);
  if (mode.mode === 'read-only') return blocked(mode.reason ?? 'read-only');
  if (!onPage) return allow;
  const problem = pageProblem(run, facts);
  return problem === undefined ? allow : deny(`${what} is not allowed here: ${problem}.`);
}
