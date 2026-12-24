// @ts-check
import fs from 'node:fs';
import path from 'node:path';

/**
 * How the architecture rules turn an import specifier into a file of the package: relative paths
 * and `#` (package.json `imports`) subpaths; bare package names are none of their business.
 */

/** @typedef {{ dir: string, imports: Record<string, unknown> }} PackageInfo */

/** @type {Map<string, PackageInfo | null>} */
const packages = new Map();

/**
 * The nearest package.json at or above `dir`: its folder and its `imports` field.
 * @param {string} dir
 * @returns {PackageInfo | null}
 */
export function packageOf(dir) {
  const known = packages.get(dir);
  if (known !== undefined) return known;
  /** @type {PackageInfo | null} */
  let found;
  const file = path.join(dir, 'package.json');
  if (fs.existsSync(file)) {
    /** @type {unknown} */
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    const { imports } = /** @type {{ imports?: Record<string, unknown> }} */ (parsed);
    found = { dir, imports: imports ?? {} };
  } else {
    const parent = path.dirname(dir);
    found = parent === dir ? null : packageOf(parent);
  }
  packages.set(dir, found);
  return found;
}

/**
 * Resolves a `#` specifier through `imports` (exact keys and keys with one `*`).
 * @param {string} specifier
 * @param {PackageInfo} pkg
 * @returns {string | undefined}
 */
function resolveSubpath(specifier, pkg) {
  for (const [key, target] of Object.entries(pkg.imports)) {
    if (typeof target !== 'string') continue;
    if (key === specifier) return path.resolve(pkg.dir, target);
    const star = key.indexOf('*');
    if (star < 0) continue;
    const prefix = key.slice(0, star);
    const suffix = key.slice(star + 1);
    if (specifier.startsWith(prefix) && specifier.endsWith(suffix)) {
      const middle = specifier.slice(prefix.length, specifier.length - suffix.length);
      return path.resolve(pkg.dir, target.replace(/\*/g, middle));
    }
  }
  return undefined;
}

/**
 * @param {string} target
 * @param {string} base
 */
export const inside = (target, base) => target === base || target.startsWith(base + path.sep);

/**
 * The path a relative or `#` specifier names, or `undefined` for a package name.
 * @param {string} specifier
 * @param {string} fromFile the importing file
 * @param {PackageInfo} pkg the importing file's package
 * @returns {string | undefined}
 */
export function resolveImport(specifier, fromFile, pkg) {
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    return path.resolve(path.dirname(fromFile), specifier);
  }
  if (specifier.startsWith('#')) return resolveSubpath(specifier, pkg);
  return undefined;
}

/**
 * The files a resolved import may name: `foo.js` names `foo.ts` (`.mjs` `.mts`, `.cjs` `.cts`).
 * @param {string} target
 * @returns {string[]}
 */
export const sourceCandidates = (target) => [target, target.replace(/\.(m|c)?js$/, '.$1ts')];
