// THIRD_PARTY_NOTICES.md for the published packages: the licence of every package their bundles
// contain (docs/implementation/development.md#third-party-notices).
import { readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Notice {
  name: string;
  version: string;
  /** The SPDX expression from the package's `package.json`. */
  license: string;
  /** The text of the package's licence file. */
  text: string;
}

const NODE_MODULES = '/node_modules/';

/**
 * The folders of the npm packages that the given module ids (a bundle's `moduleIds`) lie in. Ids
 * outside `node_modules` (the workspace's own sources, virtual modules) are no third-party code.
 */
export function packageDirsOf(moduleIds: Iterable<string>): string[] {
  const dirs = new Set<string>();
  for (const raw of moduleIds) {
    const id = raw.replaceAll('\\', '/').split('?')[0]!;
    const at = id.lastIndexOf(NODE_MODULES);
    if (raw.startsWith('\0') || at < 0) continue;
    const rest = id.slice(at + NODE_MODULES.length).split('/');
    const name = rest[0]!.startsWith('@') ? `${rest[0]}/${rest[1]}` : rest[0]!;
    dirs.add(id.slice(0, at + NODE_MODULES.length + name.length));
  }
  return [...dirs].sort();
}

/** The folder of the installed package `name` as the package in `fromDir` sees it. */
export function installedPackageDir(fromDir: string, name: string): string {
  return realpathSync(join(fromDir, 'node_modules', name));
}

const LICENSE_FILE = /^(?:licen[cs]e|copying)(?:[.-][^/]*)?$/i;

/** The notice of the package in `dir`; throws when it has no licence file or SPDX expression. */
export function readNotice(dir: string): Notice {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as Record<
    string,
    unknown
  >;
  const id = `${String(pkg['name'])}@${String(pkg['version'])}`;
  const license = pkg['license'];
  if (typeof license !== 'string') {
    throw new Error(`${id} (${dir}) declares no SPDX licence in its package.json`);
  }
  const file = readdirSync(dir)
    .filter((name) => LICENSE_FILE.test(name))
    .sort()[0];
  if (file === undefined) {
    throw new Error(`${id} (${dir}) has no licence file to ship with the bundle`);
  }
  return {
    name: String(pkg['name']),
    version: String(pkg['version']),
    license,
    text: readFileSync(join(dir, file), 'utf8'),
  };
}

/**
 * The notices of a Vite build's licence report (`build.license` with a `.json` file name). Throws
 * for an entry without a licence, which Vite writes when a package has no licence file, unless
 * `sameLicenceAs` names a package of the report whose text is that package's licence too (one from
 * the same repository).
 */
export function readViteLicenses(
  file: string,
  sameLicenceAs: Record<string, string> = {},
): Notice[] {
  const entries = JSON.parse(readFileSync(file, 'utf8')) as unknown;
  if (!Array.isArray(entries)) throw new Error(`${file} is no Vite licence report`);
  const textOf = new Map<unknown, unknown>(
    entries.map((entry: Record<string, unknown>) => [entry['name'], entry['text']]),
  );
  return entries.map((entry: Record<string, unknown>) => {
    const { name, version, identifier } = entry;
    const text =
      entry['text'] ?? (typeof name === 'string' ? textOf.get(sameLicenceAs[name]) : undefined);
    if (
      typeof name !== 'string' ||
      typeof version !== 'string' ||
      typeof identifier !== 'string' ||
      typeof text !== 'string'
    ) {
      throw new Error(
        `${file}: ${String(name)}@${String(version)} has no licence identifier or text`,
      );
    }
    return { name, version, license: identifier, text };
  });
}

/** One entry per name and version, sorted, each with its licence text. */
export function renderNotices(product: string, notices: Iterable<Notice>): string {
  const unique = new Map<string, Notice>();
  for (const notice of notices) unique.set(`${notice.name}@${notice.version}`, notice);
  const sorted = [...unique.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version),
  );
  const sections = sorted.map(({ name, version, license, text }) => {
    const longestRun = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
    const fence = '`'.repeat(Math.max(3, longestRun + 1));
    return `## ${name} ${version} (${license})\n\n${fence}text\n${text.trimEnd()}\n${fence}\n`;
  });
  return [
    '# Third-party notices\n',
    `${product} contains code or fonts of the following packages. Each is listed with its licence.\n`,
    ...sections,
  ].join('\n');
}

export function writeNotices(file: string, product: string, notices: Iterable<Notice>): void {
  writeFileSync(file, renderNotices(product, notices));
}
