import type { ReleaseConfig, ReleasePackage } from './config.js';
import { TYPES, bumpOf, parseTitle } from './conventional.js';

export interface TitleCheck {
  errors: string[];
  warnings: string[];
  /** What merging the PR releases, per package scope (`minor`, `breaking`, or `–`). */
  effects: Record<string, string>;
}

const FORMAT = 'Expected `type(scope[,scope…])[!]: description`, e.g. `feat(bridge): add markers`.';

const isTest = (file: string) => /\.test\.ts$/.test(file) || file.includes('/test/');
const within = (file: string, dir: string) => file.startsWith(`${dir}/`);

/**
 * Checks that a PR title, which becomes the squash commit title, says which packages it releases.
 * `changedFiles` are the files the PR changes, relative to the repo root; `dependencyDirs` are the
 * package directories whose runtime `dependencies` changed.
 */
export function checkPrTitle(
  title: string,
  changedFiles: readonly string[],
  config: ReleaseConfig,
  dependencyDirs: readonly string[] = [],
): TitleCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const effects: Record<string, string> = {};
  for (const pkg of config.packages) effects[pkg.scope] = '–';

  const parsed = parseTitle(title);
  if (!parsed) {
    errors.push(`Title is not a Conventional Commit title. ${FORMAT}`);
    return { errors, warnings, effects };
  }

  if (!(TYPES as readonly string[]).includes(parsed.type)) {
    errors.push(`Unknown type \`${parsed.type}\`. Allowed: ${TYPES.join(', ')}.`);
  }
  const packageScopes = config.packages.map((p) => p.scope);
  const allowedScopes = [...packageScopes, ...config.otherScopes];
  for (const scope of parsed.scopes) {
    if (!allowedScopes.includes(scope)) {
      errors.push(`Unknown scope \`${scope}\`. Allowed: ${allowedScopes.join(', ')}.`);
    }
  }

  // `fix(release): …` changes tooling that no package ships, so it releases nothing.
  const toolingOnly =
    parsed.scopes.length > 0 && parsed.scopes.every((s) => config.unshippedScopes.includes(s));
  const bump = toolingOnly ? null : bumpOf(parsed);
  const named = config.packages.filter((p) => parsed.scopes.includes(p.scope));
  if (bump !== null && named.length === 0) {
    errors.push(
      `\`${parsed.type}${parsed.breaking ? '!' : ''}\` releases a package, so the title must name ` +
        `at least one of: ${packageScopes.join(', ')}. ${FORMAT}`,
    );
  }

  const touchesShared = changedFiles.some((f) => config.sharedDirs.some((d) => within(f, d)));
  for (const pkg of named) {
    if (
      !touchesShared &&
      !changedFiles.some((f) => [pkg.dir, ...(pkg.extraDirs ?? [])].some((d) => within(f, d)))
    ) {
      errors.push(
        `Scope \`${pkg.scope}\` is named, but nothing in ${[pkg.dir, ...(pkg.extraDirs ?? [])].join('/, ')}/ or ` +
          `${config.sharedDirs.join(', ')}/ changed.`,
      );
    }
  }

  /** Every directory built into a package: its own, the ones only it ships, and the shared ones. */
  const dirsOf = (pkg: ReleasePackage) => [pkg.dir, ...(pkg.extraDirs ?? []), ...config.sharedDirs];

  if (bump !== null) {
    for (const pkg of config.packages) {
      if (named.includes(pkg)) {
        effects[pkg.scope] = parsed.breaking ? 'breaking' : bump;
        continue;
      }
      const changedSrc = dirsOf(pkg).filter((d) =>
        changedFiles.some((f) => within(f, `${d}/src`) && !isTest(f)),
      );
      if (changedSrc.length > 0) {
        warnings.push(
          `${changedSrc.map((d) => `${d}/src`).join(', ')} changed, but the title doesn't name ` +
            `\`${pkg.scope}\`, so it won't be released.`,
        );
      }
    }
  }

  const changedDeps = dependencyDirs.filter((d) =>
    config.packages.some((p) => dirsOf(p).includes(d)),
  );
  if (changedDeps.length > 0) {
    const unreleased = config.packages.filter((p) => !named.includes(p) || bump === null);
    const affected = unreleased.filter((p) => changedDeps.some((d) => dirsOf(p).includes(d)));
    if (affected.length > 0) {
      warnings.push(
        `\`dependencies\` changed in ${changedDeps.join(', ')}, but the title ` +
          (bump === null
            ? `(\`${parsed.type}\`) releases nothing`
            : `doesn't name ${affected.map((p) => `\`${p.scope}\``).join(', ')}`) +
          `. Until released, the shipped ${affected.length > 1 ? 'packages keep' : 'package keeps'} the old dependencies.`,
      );
    }
  }

  return { errors, warnings, effects };
}
