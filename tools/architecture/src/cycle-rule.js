// @ts-check
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { inside, packageOf, resolveImport, sourceCandidates } from './resolve.js';

/**
 * `architecture/no-cycle`: a file must not import, through any chain of its package's files,
 * something that imports it back (docs/implementation/architecture.md#bridge-hexagonal-ports--adapters).
 * In a cycle, which module runs first depends on which one is imported first, so a value can be
 * read before it is set. Only value imports count: `import type` (also all-inline `type`) and
 * `export type` are erased, and `import()` runs after the modules are set up. `require('…')`
 * counts. The file being linted is read from its AST (so unsaved edits count); the others from
 * disk, parsed with the TypeScript compiler and cached by modification time. Only TypeScript files
 * of the same package are followed.
 */

const SOURCE = /\.(m|c)?ts$/;

/** @type {Map<string, { mtime: number, specifiers: string[] }>} */
const parsed = new Map();

/**
 * The value-import specifiers of a file on disk.
 * @param {string} file
 * @returns {string[]}
 */
function specifiersOnDisk(file) {
  let mtime;
  try {
    mtime = fs.statSync(file).mtimeMs;
  } catch {
    return [];
  }
  const known = parsed.get(file);
  if (known?.mtime === mtime) return known.specifiers;
  const text = fs.readFileSync(file, 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false);
  /** @type {string[]} */
  const specifiers = [];
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const clause = statement.importClause;
      const typeOnly =
        clause !== undefined &&
        (clause.isTypeOnly ||
          (clause.name === undefined &&
            clause.namedBindings !== undefined &&
            ts.isNamedImports(clause.namedBindings) &&
            clause.namedBindings.elements.length > 0 &&
            clause.namedBindings.elements.every((element) => element.isTypeOnly)));
      if (!typeOnly) specifiers.push(statement.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(statement) &&
      statement.moduleSpecifier !== undefined &&
      ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      const clause = statement.exportClause;
      const typeOnly =
        statement.isTypeOnly ||
        (clause !== undefined &&
          ts.isNamedExports(clause) &&
          clause.elements.length > 0 &&
          clause.elements.every((element) => element.isTypeOnly));
      if (!typeOnly) specifiers.push(statement.moduleSpecifier.text);
    }
  }
  if (text.includes('require(')) {
    /** @param {ts.Node} node */
    const visit = (node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === 'require' &&
        node.arguments[0] !== undefined &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        specifiers.push(node.arguments[0].text);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  parsed.set(file, { mtime, specifiers });
  return specifiers;
}

/**
 * The TypeScript file of the package a specifier names, if there is one.
 * @param {string} specifier
 * @param {string} fromFile
 * @param {import('./resolve.js').PackageInfo} pkg
 * @returns {string | undefined}
 */
function sourceFile(specifier, fromFile, pkg) {
  const target = resolveImport(specifier, fromFile, pkg);
  if (target === undefined || !inside(target, pkg.dir)) return undefined;
  return sourceCandidates(target).find((file) => SOURCE.test(file) && fs.existsSync(file));
}

/**
 * @typedef {import('estree').Node & { importKind?: string, exportKind?: string }} TsNode
 */

/**
 * Whether an import or export declaration of the linted file is erased (type only).
 * @param {TsNode} node
 * @returns {boolean}
 */
function typeOnly(node) {
  if (node.importKind === 'type' || node.exportKind === 'type') return true;
  if (node.type !== 'ImportDeclaration' && node.type !== 'ExportNamedDeclaration') return false;
  const specifiers = /** @type {TsNode[]} */ (node.specifiers);
  return (
    specifiers.length > 0 &&
    specifiers.every(
      (specifier) => specifier.importKind === 'type' || specifier.exportKind === 'type',
    )
  );
}

/** @type {import('eslint').Rule.RuleModule} */
export const cycleRule = {
  meta: {
    type: 'problem',
    docs: { description: 'Forbid value-import cycles between the files of a package.' },
    schema: [],
    messages: {
      cycleFound:
        '"{{specifier}}" closes an import cycle: {{cycle}}. Move what both need into a file both import, or make one import type-only.',
    },
  },
  create(context) {
    const self = context.filename;
    const pkg = packageOf(path.dirname(self));
    if (!pkg) return {};
    /** @type {Set<string>} */
    const visited = new Set([self]);

    /**
     * A chain of imports from `file` back to the linted file, or `undefined`.
     * @param {string} file
     * @returns {string[] | undefined}
     */
    const pathBack = (file) => {
      if (visited.has(file)) return undefined;
      visited.add(file);
      for (const specifier of specifiersOnDisk(file)) {
        const next = sourceFile(specifier, file, pkg);
        if (next === undefined) continue;
        if (next === self) return [file, self];
        const rest = pathBack(next);
        if (rest) return [file, ...rest];
      }
      return undefined;
    };

    /** @param {import('estree').Node | null | undefined} source */
    const check = (source) => {
      if (source?.type !== 'Literal' || typeof source.value !== 'string') return;
      const specifier = source.value;
      const target = sourceFile(specifier, self, pkg);
      if (target === undefined) return;
      const chain = target === self ? [self] : pathBack(target);
      if (!chain) return;
      const cycle = [self, ...chain].map((file) => path.relative(pkg.dir, file)).join(' → ');
      context.report({ node: source, messageId: 'cycleFound', data: { specifier, cycle } });
    };

    return {
      ImportDeclaration: (node) => {
        if (!typeOnly(node)) check(node.source);
      },
      ExportNamedDeclaration: (node) => {
        if (!typeOnly(node)) check(node.source);
      },
      ExportAllDeclaration: (node) => {
        if (!typeOnly(node)) check(node.source);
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
