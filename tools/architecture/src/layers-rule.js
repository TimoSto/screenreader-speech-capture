// @ts-check
import fs from 'node:fs';
import path from 'node:path';

/**
 * `architecture/layers`: a file may import only the folders and files its layer allows
 * (docs/implementation/architecture.md#bridge-hexagonal-ports--adapters). Each relative or `#` (package.json
 * `imports`) specifier is resolved to a path, so no spelling of the path gets around the rule; bare
 * package names are left to `no-restricted-imports`. `allow` lists paths relative to the package
 * folder (`src/domain`, `src/main.ts`, `package.json`); an empty list forbids every import of the
 * package's own files, so a file in a folder no block names fails until it is given a layer.
 * `ownFolderIn` names a folder whose subfolders are closed to each other: a file below it may also
 * import from its own subfolder there, without `allow` listing it.
 * `ignore` is a regex for specifiers that name generated modules, not files (SvelteKit's `./$types`).
 */

/** @typedef {{ dir: string, imports: Record<string, unknown> }} PackageInfo */
/** @typedef {{ allow: string[], message: string, ignore?: string, ownFolderIn?: string }} Options */

/** @type {Map<string, PackageInfo | null>} */
const packages = new Map();

/**
 * The nearest package.json at or above `dir`: its folder and its `imports` field.
 * @param {string} dir
 * @returns {PackageInfo | null}
 */
function packageOf(dir) {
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
      return path.resolve(pkg.dir, target.replace('*', middle));
    }
  }
  return undefined;
}

/**
 * @param {string} target
 * @param {string} base
 */
const inside = (target, base) => target === base || target.startsWith(base + path.sep);

/** @type {import('eslint').Rule.RuleModule} */
export const layersRule = {
  meta: {
    type: 'problem',
    docs: { description: 'Allow imports only from the folders of the file’s layer.' },
    schema: [
      {
        type: 'object',
        properties: {
          allow: { type: 'array', items: { type: 'string' } },
          message: { type: 'string' },
          ignore: { type: 'string' },
          ownFolderIn: { type: 'string' },
        },
        required: ['allow', 'message'],
        additionalProperties: false,
      },
    ],
    messages: {
      otherPackage:
        '"{{specifier}}" leaves this package. Import another package by its name, so its own rules apply.',
      notAllowed: '"{{specifier}}" is not allowed here. {{message}}',
    },
  },
  create(context) {
    /** @type {unknown} */
    const options = context.options[0];
    const { allow, message, ignore, ownFolderIn } = /** @type {Options} */ (options);
    const pkg = packageOf(path.dirname(context.filename));
    if (!pkg) return {};
    const allowed = allow.map((entry) => path.resolve(pkg.dir, entry));
    if (ownFolderIn !== undefined) {
      const base = path.resolve(pkg.dir, ownFolderIn);
      if (inside(context.filename, base)) {
        const [own = ''] = path.relative(base, context.filename).split(path.sep);
        allowed.push(path.join(base, own));
      }
    }
    const ignored = ignore === undefined ? undefined : new RegExp(ignore);

    /** @param {import('estree').Node | null | undefined} source */
    const check = (source) => {
      if (source?.type !== 'Literal' || typeof source.value !== 'string') return;
      const specifier = source.value;
      if (ignored?.test(specifier)) return;
      let target;
      if (specifier.startsWith('./') || specifier.startsWith('../')) {
        target = path.resolve(path.dirname(context.filename), specifier);
      } else if (specifier.startsWith('#')) {
        target = resolveSubpath(specifier, pkg);
      }
      if (target === undefined) return;
      // `foo.js` names `foo.ts`; an allowed file entry is written with its source extension.
      const candidates = [target, target.replace(/\.(m|c)?js$/, '.$1ts')];
      if (!inside(target, pkg.dir)) {
        context.report({ node: source, messageId: 'otherPackage', data: { specifier } });
      } else if (!candidates.some((file) => allowed.some((base) => inside(file, base)))) {
        context.report({ node: source, messageId: 'notAllowed', data: { specifier, message } });
      }
    };

    return {
      ImportDeclaration: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source),
    };
  },
};

/** The plugin `architecture` that eslint.config.js registers. */
export default { rules: { layers: layersRule } };
