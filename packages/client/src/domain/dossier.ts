// The dossier folder: its layout and the rules across files (docs/usage/dossiers.md). The
// front matter of a single file is checked by the adapter that reads it.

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
      /** Paths under the base URL where nobody but the user types (the run guard). */
      loginPaths: readonly string[];
    }
  | { kind: 'page'; path: string }
  | {
      kind: 'workflow';
      path: string;
      page: string;
      notes: readonly string[];
      body: string;
      readOnly: boolean;
    }
  | {
      kind: 'note';
      path: string;
      /** Sign-in hosts, as host names, with what they are. */
      loginHosts: Readonly<Record<string, string>>;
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
  const sub = second === 'pages' || second === 'workflows';
  if (third === undefined) {
    if (isFile) {
      if (second === 'app.md') return { role: 'app' };
      if (second === 'questions.md' || !second.endsWith('.md')) return { role: 'ignored' };
      return unexpected('expected app.md, questions.md, pages/ or workflows/');
    }
    if (second === 'runs') return unexpected('runs are kept locally, never in the dossier folder');
    return sub
      ? { role: 'folder' }
      : unexpected('expected app.md, questions.md, pages/ or workflows/');
  }
  // Whatever is below an unexpected folder is already reported with it.
  if (!sub || deeper.length > 0) return { role: 'ignored' };
  if (!isFile) return unexpected(`"${second}/" holds only markdown files`);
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
    if (!hasSteps(document.body)) {
      report(document.path, 'needs a "## Steps" section with at least one numbered step');
    }
  }

  problems.sort((a, b) => a.file.localeCompare(b.file, 'en'));
  return { root: dossiers.root, apps: apps.length, notes, problems };
}
