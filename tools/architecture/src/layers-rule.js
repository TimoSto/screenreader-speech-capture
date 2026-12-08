// @ts-check
import path from 'node:path';
import { cycleRule } from './cycle-rule.js';
import { inside, packageOf, resolveImport, sourceCandidates } from './resolve.js';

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
 * `require('…')` with a literal and a type-level `import('…')` (`typeof import('…')`, too) are
 * checked like an import: a type dependency counts as much as a value one.
 */

/** @typedef {{ allow: string[], message: string, ignore?: string, ownFolderIn?: string }} Options */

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
      const target = resolveImport(specifier, context.filename, pkg);
      if (target === undefined) return;
      // An allowed file entry is written with its source extension.
      const candidates = sourceCandidates(target);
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
      // typescript-eslint's node, not in ESTree's types: its `argument` is a `TSLiteralType`.
      /** @param {{ argument?: { type: string, literal?: import('estree').Node } }} node */
      TSImportType: (node) => {
        if (node.argument?.type === 'TSLiteralType') check(node.argument.literal);
      },
      CallExpression: (node) => {
        if (node.callee.type === 'Identifier' && node.callee.name === 'require') {
          const [first] = node.arguments;
          if (first?.type === 'Literal') check(first);
        }
      },
    };
  },
};

/** The plugin `architecture` that eslint.config.js registers. */
export default { rules: { layers: layersRule, 'no-cycle': cycleRule } };
