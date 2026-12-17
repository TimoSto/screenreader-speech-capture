// The dossier folder: its layout and the rules across files (docs/usage/dossiers.md). The
// front matter of a single file is checked by the adapter that reads it.
import {
  hasSection,
  isLanguageTag,
  quotedInSteps,
  readGlossary,
  type GlossaryRow,
} from './dossier-glossary.js';

/** The version of the format, `dossier:` in the front matter. */
export const DOSSIER_VERSION = 1;

/** Something that makes the dossiers invalid. `file` is relative to the folder, `.` the folder itself. */
export interface DossierProblem {
  file: string;
  message: string;
}

/** A file, folder or link under `apps/` or `shared/`, as a `/`-separated path in the folder. */
export interface DossierEntry {
  path: string;
  type: 'file' | 'directory' | 'symlink';
}

/** What a markdown file of the folder holds that the rules across files need. */
export type DossierDocument =
  | {
      kind: 'app';
      path: string;
      uses: readonly string[];
      environments: Readonly<Record<string, EnvironmentKind>>;
      productionHosts: readonly string[];
      /** Paths under the base URL where nobody but the user types (the skills stop and ask). */
      loginPaths: readonly string[];
      /** The language the files quote the UI in. */
      uiLanguage: string | undefined;
      destructive: readonly string[];
      body: string;
    }
  | { kind: 'page'; path: string; body: string }
  | {
      kind: 'workflow';
      path: string;
      page: string;
      notes: readonly string[];
      /** The other apps it enters. All their restrictions apply to a run of it. */
      apps: readonly string[];
      body: string;
      readOnly: boolean;
    }
  | {
      kind: 'note';
      path: string;
      /** Sign-in hosts, as host names, with what they are. */
      loginHosts: Readonly<Record<string, string>>;
      /** They add to those of every app that uses the note. */
      productionHosts: readonly string[];
      destructive: readonly string[];
      body: string;
    }
  /** The glossary of one more UI language, `apps/<app>/labels/<language>.md`. */
  | {
      kind: 'labels';
      path: string;
      body: string;
      /** The body's first line in the file. */ bodyLine: number;
    };

/** What an environment of an app is: only `test` ever lets a run change data. */
export type EnvironmentKind = 'test' | 'production';

export interface DossierFolder {
  /** The absolute path of the folder. */
  root: string;
  entries: readonly DossierEntry[];
  /** The files whose front matter is valid. */
  documents: readonly DossierDocument[];
  /** What is wrong with single files. */
  problems: readonly DossierProblem[];
}

export interface DossierReport {
  root: string;
  apps: number;
  notes: number;
  /** Sorted by file; valid without any. */
  problems: DossierProblem[];
  /** What may be a mistake, sorted by file; the folder is valid with them. */
  warnings: DossierProblem[];
}

/** What a path stands for in the layout. */
export type DossierRole =
  | { role: DossierDocument['kind'] }
  /** A folder of the layout, or a file that isn't the dossier's business. */
  | { role: 'folder' | 'ignored' }
  | { role: 'unexpected'; message: string };

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Whether `name` can name an app, page, workflow, note or environment. */
export function isDossierName(name: string): boolean {
  return NAME.test(name);
}

const unexpected = (message: string): DossierRole => ({ role: 'unexpected', message });

const badName = (name: string): DossierRole =>
  unexpected(`"${name}" is not a lowercase kebab-case name, for example "date-picker"`);

function markdown(file: string, role: DossierDocument['kind']): DossierRole {
  if (!file.endsWith('.md')) return { role: 'ignored' };
  const name = file.slice(0, -'.md'.length);
  return isDossierName(name) ? { role } : badName(name);
}

const EXPECTED_IN_APP = 'expected app.md, questions.md, pages/, workflows/ or labels/';

function glossaryFile(file: string): DossierRole {
  if (!file.endsWith('.md')) return { role: 'ignored' };
  const tag = file.slice(0, -'.md'.length);
  return isLanguageTag(tag)
    ? { role: 'labels' }
    : unexpected(`"${tag}" is not a language tag: name a glossary after its language, "de.md"`);
}

export function dossierRole({ path, type }: DossierEntry): DossierRole {
  if (type === 'symlink') return unexpected('symbolic links are not followed: use a real file');
  const [top, ...rest] = path.split('/');
  const isFile = type === 'file';
  if (top === 'shared') {
    const [file, ...deeper] = rest;
    if (file === undefined) {
      return isFile ? unexpected('"shared" must be a folder') : { role: 'folder' };
    }
    if (deeper.length > 0) return { role: 'ignored' };
    return isFile ? markdown(file, 'note') : unexpected('notes can\'t be in folders of "shared/"');
  }
  const [app, second, third, ...deeper] = rest;
  if (app === undefined) return isFile ? unexpected('"apps" must be a folder') : { role: 'folder' };
  if (second === undefined) {
    if (isFile) {
      return app.endsWith('.md')
        ? unexpected('expected an app folder, "apps/<app>/app.md"')
        : { role: 'ignored' };
    }
    return isDossierName(app) ? { role: 'folder' } : badName(app);
  }
  const sub = second === 'pages' || second === 'workflows' || second === 'labels';
  if (third === undefined) {
    if (isFile) {
      if (second === 'app.md') return { role: 'app' };
      if (second === 'questions.md' || !second.endsWith('.md')) return { role: 'ignored' };
      return unexpected(EXPECTED_IN_APP);
    }
    if (second === 'runs') return unexpected('runs are kept locally, never in the dossier folder');
    return sub ? { role: 'folder' } : unexpected(EXPECTED_IN_APP);
  }
  // Whatever is below an unexpected folder is already reported with it.
  if (!sub || deeper.length > 0) return { role: 'ignored' };
  if (!isFile) return unexpected(`"${second}/" holds only markdown files`);
  if (second === 'labels') return glossaryFile(third);
  return markdown(third, second === 'pages' ? 'page' : 'workflow');
}

/** Whether the markdown body has a `## Steps` section with a numbered item. */
export function hasSteps(body: string): boolean {
  let fenced = false;
  let inSteps = false;
  for (const line of body.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced) continue;
    const heading = /^(#{1,6})\s+(.*?)\s*$/.exec(line);
    if (heading && (heading[1] ?? '').length <= 2) {
      inSteps = heading[1] === '##' && heading[2] === 'Steps';
    } else if (inSteps && /^\s*\d+[.)]\s+\S/.test(line)) {
      return true;
    }
  }
  return false;
}

/** The rules across files: the layout and every link. */
export function checkDossier(dossiers: DossierFolder): DossierReport {
  const problems: DossierProblem[] = [...dossiers.problems];
  const report = (file: string, message: string) => problems.push({ file, message });
  const files = new Set(dossiers.entries.filter((e) => e.type === 'file').map((e) => e.path));
  const apps: string[] = [];
  let notes = 0;

  if (!dossiers.entries.some((e) => e.path === 'apps' || e.path === 'shared')) {
    report('.', 'neither "apps/" nor "shared/" is here: pass the root of the dossier folder');
  }
  for (const entry of dossiers.entries) {
    const role = dossierRole(entry);
    if (role.role === 'unexpected') report(entry.path, role.message);
    if (role.role === 'note') notes++;
    const app = /^apps\/([^/]+)$/.exec(entry.path)?.[1];
    if (app !== undefined && entry.type === 'directory') apps.push(app);
  }
  for (const app of apps) {
    const file = `apps/${app}/app.md`;
    if (!files.has(file)) report(file, 'missing: every app folder needs an app.md');
  }

  const links = (file: string, field: string, names: readonly string[]) => {
    for (const name of names) {
      const target = `shared/${name}.md`;
      if (!files.has(target)) report(file, `\`${field}\`: there is no note "${name}" (${target})`);
    }
  };
  for (const document of dossiers.documents) {
    if (document.kind === 'app') links(document.path, 'uses', document.uses);
    if (document.kind !== 'workflow') continue;
    links(document.path, 'notes', document.notes);
    const app = document.path.split('/')[1] ?? '';
    const page = `apps/${app}/pages/${document.page}.md`;
    if (!files.has(page)) {
      report(document.path, `\`page\`: there is no page "${document.page}" (${page})`);
    }
    for (const message of checkApps(document, dossiers.documents, apps)) {
      report(document.path, `\`apps\`: ${message}`);
    }
    if (!hasSteps(document.body)) {
      report(document.path, 'needs a "## Steps" section with at least one numbered step');
    }
  }

  const warnings: DossierProblem[] = [];
  checkGlossaries(dossiers.documents, files, report, (file, message) =>
    warnings.push({ file, message }),
  );

  const byFile = (a: DossierProblem, b: DossierProblem) => a.file.localeCompare(b.file, 'en');
  problems.sort(byFile);
  warnings.sort(byFile);
  return { root: dossiers.root, apps: apps.length, notes, problems, warnings };
}

type Report = (file: string, message: string) => void;
type Kind<K extends DossierDocument['kind']> = Extract<DossierDocument, { kind: K }>;

const appOf = (path: string) => path.split('/')[1] ?? '';
const oneLine = (text: string) => text.replace(/\s+/g, ' ');

/** The `app.md` of `name`; not there if it is missing or invalid, which is reported already. */
function findApp(documents: readonly DossierDocument[], name: string): Kind<'app'> | undefined {
  return documents.find(
    (d): d is Kind<'app'> => d.kind === 'app' && d.path === `apps/${name}/app.md`,
  );
}

/** What is wrong with the other apps a workflow names. */
function checkApps(
  workflow: Kind<'workflow'>,
  documents: readonly DossierDocument[],
  folders: readonly string[],
): string[] {
  const own = appOf(workflow.path);
  const problems: string[] = [];
  for (const name of workflow.apps) {
    if (name === own)
      problems.push(`"${name}" is the app the workflow is in: name only the others`);
    else if (!folders.includes(name)) problems.push(`there is no app "${name}" (apps/${name}/)`);
  }
  // A run is in one environment: without a common name it could mix a test app with a live one.
  const names = [...new Set([own, ...workflow.apps])];
  const apps = names.map((name) => findApp(documents, name));
  const [first, ...others] = apps.flatMap((app) => (app ? [Object.keys(app.environments)] : []));
  if (
    first !== undefined &&
    apps.every((app) => app !== undefined) &&
    !first.some((environment) => others.every((list) => list.includes(environment)))
  ) {
    problems.push(`${names.join(', ')} have no environment name in common`);
  }
  return problems;
}

/** The shared notes of an app: those it uses and those its workflows need. */
function notesOf(app: Kind<'app'>, documents: readonly DossierDocument[]): Kind<'note'>[] {
  const name = appOf(app.path);
  const names = new Set(app.uses);
  for (const d of documents) {
    if (d.kind === 'workflow' && appOf(d.path) === name) d.notes.forEach((n) => names.add(n));
  }
  return documents.filter(
    (d): d is Kind<'note'> =>
      d.kind === 'note' && names.has(d.path.slice('shared/'.length, -'.md'.length)),
  );
}

/** The texts an app's glossary of `language` has a row for. */
function glossaryTexts(
  documents: readonly DossierDocument[],
  name: string,
  language: string,
): string[] {
  const path = `apps/${name}/labels/${language}.md`.toLowerCase();
  const glossary = documents.find((d) => d.kind === 'labels' && d.path.toLowerCase() === path);
  const primary = findApp(documents, name)?.uiLanguage;
  if (glossary === undefined || primary === undefined) return [];
  return readGlossary(glossary.body, [primary, language, 'where'], 1).rows.map((row) => row.text);
}

/** The glossaries' rules: their table, their language, and what they must and should cover. */
function checkGlossaries(
  documents: readonly DossierDocument[],
  files: ReadonlySet<string>,
  report: Report,
  warn: Report,
): void {
  const badTags = new Set<string>();
  for (const glossary of documents) {
    if (glossary.kind !== 'labels') continue;
    const name = appOf(glossary.path);
    const app = findApp(documents, name);
    if (app === undefined) continue;
    const language = glossary.path.slice(glossary.path.lastIndexOf('/') + 1, -'.md'.length);
    if (app.uiLanguage === undefined) {
      report(glossary.path, "app.md has no `uiLanguage`: the table's first column needs one");
      continue;
    }
    if (!isLanguageTag(app.uiLanguage)) {
      if (!badTags.has(app.path)) {
        report(app.path, `\`uiLanguage\`: "${app.uiLanguage}" is not a language tag, like "en"`);
      }
      badTags.add(app.path);
      continue;
    }
    if (language.toLowerCase() === app.uiLanguage.toLowerCase()) {
      report(
        glossary.path,
        `${language} is the app's \`uiLanguage\`: the files themselves are in it`,
      );
      continue;
    }
    const at = (problem: string) => report(glossary.path, problem);
    const { rows, problems } = readGlossary(
      glossary.body,
      [app.uiLanguage, language, 'where'],
      glossary.bodyLine,
    );
    problems.forEach(at);
    if (!hasSection(glossary.body, 'Switching')) {
      at('needs a "## Switching" section: how a run gets the app into this language');
    }
    checkRows(rows, name, app, documents, files, at, (m) => warn(glossary.path, m));
    for (const workflow of documents) {
      if (workflow.kind !== 'workflow' || appOf(workflow.path) !== name) continue;
      const texts = new Set([
        ...rows.map((row) => row.text),
        ...workflow.apps.flatMap((other) => glossaryTexts(documents, other, language)),
      ]);
      const others = workflow.apps.map((other) => `, nor in that of ${other}`).join('');
      for (const quote of quotedInSteps(workflow.body)) {
        if (!texts.has(quote)) {
          warn(workflow.path, `"${quote}" has no row in labels/${language}.md${others}`);
        }
      }
    }
  }
}

function checkRows(
  rows: readonly GlossaryRow[],
  name: string,
  app: Kind<'app'>,
  documents: readonly DossierDocument[],
  files: ReadonlySet<string>,
  report: (message: string) => void,
  warn: (message: string) => void,
): void {
  const seen = new Set<string>();
  for (const row of rows) {
    const key = `${row.text}\n${row.where}`;
    if (seen.has(key))
      report(`line ${row.line}: "${row.text}" is in the table twice for the same place`);
    seen.add(key);
    if (row.where !== '' && !placeExists(row.where, name, files)) {
      report(
        `line ${row.line}: "${row.where}" is no page or workflow of the app, nor shared/<note>`,
      );
    }
  }
  const notes = notesOf(app, documents);
  const destructive = new Set([app, ...notes].flatMap((d) => d.destructive));
  for (const action of destructive) {
    if (!rows.some((row) => row.text === action && row.translation !== '')) {
      report(`the destructive action "${action}" needs a row with its text in this language`);
    }
  }

  const ofApp = documents.filter(
    (d) =>
      d.kind !== 'labels' &&
      d.kind !== 'note' &&
      (appOf(d.path) === name || (d.kind === 'workflow' && d.apps.includes(name))),
  );
  const quoted = [...ofApp, ...notes].map((d) => oneLine(d.body));
  quoted.push(...destructive);
  for (const row of rows) {
    if (!quoted.some((text) => text.includes(oneLine(row.text)))) {
      warn(`line ${row.line}: "${row.text}" appears in no file of the app: renamed or gone?`);
    }
  }
}

function placeExists(where: string, app: string, files: ReadonlySet<string>): boolean {
  if (where.startsWith('shared/')) return files.has(`${where}.md`);
  return (
    files.has(`apps/${app}/pages/${where}.md`) || files.has(`apps/${app}/workflows/${where}.md`)
  );
}
