import { execFileSync } from 'node:child_process';
import type { Commit } from './plan.js';
import { compareVersions, formatVersion, parseVersion } from './version.js';

function git(args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8' });
}

/** The highest version tagged as `<name>@<version>`, or `null` if there is none. */
export function lastTaggedVersion(name: string): string | null {
  const versions = git(['tag', '--list', `${name}@*`])
    .split('\n')
    .map((tag) => parseVersion(tag.slice(name.length + 1)))
    .filter((v) => v !== null)
    .sort(compareVersions);
  const last = versions.at(-1);
  return last ? formatVersion(last) : null;
}

/** Commits on the first-parent line from `ref` (exclusive) to `head`, newest first. */
export function commitsSince(ref: string, head = 'HEAD'): Commit[] {
  return git(['log', '--first-parent', '--format=%H%x1f%s%x1e', `${ref}..${head}`])
    .split('\x1e')
    .map((record) => record.trim())
    .filter((record) => record !== '')
    .map((record) => {
      const [sha = '', subject = ''] = record.split('\x1f');
      return { sha, subject };
    });
}

export function currentBranch(): string {
  return git(['rev-parse', '--abbrev-ref', 'HEAD']).trim();
}

/** Files changed on HEAD since its merge base with `base`. */
export function changedFilesSince(base: string): string[] {
  return git(['diff', '--name-only', `${base}...HEAD`])
    .split('\n')
    .filter((file) => file !== '');
}

/** True if the runtime `dependencies` of two package.json texts differ (a missing file is empty). */
export function dependenciesDiffer(before: string | null, after: string | null): boolean {
  const deps = (text: string | null): string =>
    JSON.stringify(
      (text ? (JSON.parse(text) as { dependencies?: unknown }) : {}).dependencies ?? {},
    );
  return deps(before) !== deps(after);
}

/** Of `dirs`, those whose package.json `dependencies` on HEAD differ from the merge base with `base`. */
export function changedDependencyDirs(base: string, dirs: readonly string[]): string[] {
  const mergeBase = git(['merge-base', base, 'HEAD']).trim();
  const show = (rev: string, dir: string): string | null => {
    try {
      return execFileSync('git', ['show', `${rev}:${dir}/package.json`], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
    } catch {
      return null;
    }
  };
  return dirs.filter((dir) => dependenciesDiffer(show(mergeBase, dir), show('HEAD', dir)));
}
