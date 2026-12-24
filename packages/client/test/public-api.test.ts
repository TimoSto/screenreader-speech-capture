// The exports of the client's two entry points (`.` and `./playwright`) and the shape of every
// exported type, pinned in `api/*.api.txt`. A removed export, a removed or retyped field or method,
// a new required option: each changes the snapshot, so the pull request shows it and its title
// (`feat` or `fix!`) has to match. Not a Node-free file: it reads the sources with the TypeScript compiler,
// so it needs no build.
//
// An intended change updates the files: `pnpm test packages/client/test/public-api.test.ts -u`.
// (docs/implementation/development.md#the-public-api-and-the---json-output-are-pinned)
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import packageJson from '../package.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const program = ts.createProgram({
  rootNames: [`${root}src/index.ts`, `${root}src/playwright.ts`],
  options: {
    ...ts.getDefaultCompilerOptions(),
    target: ts.ScriptTarget.ES2023,
    lib: ['lib.es2023.d.ts'],
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    strict: true,
    exactOptionalPropertyTypes: true,
    noUncheckedIndexedAccess: true,
    skipLibCheck: true,
    noEmit: true,
    // The same resolution as `tsconfig.json`, so the fixture's own entry resolves.
    paths: { '@screenreader-speech-capture/client/playwright': [`${root}src/playwright.ts`] },
    types: ['node'],
  },
});
const checker = program.getTypeChecker();

const FLAGS =
  ts.TypeFormatFlags.NoTruncation |
  ts.TypeFormatFlags.WriteArrowStyleSignature |
  ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope;

/** A type as text, without the machine's paths of `import("…")`. */
function show(type: ts.Type, at: ts.Node): string {
  return checker.typeToString(type, at, FLAGS).replace(/import\("[^"]*"\)\./g, '');
}

/**
 * Declared by the standard library or `@types/node`, not by the client or another package. A
 * member without a declaration (a mapped type's) is the client's.
 */
const fromPlatform = (property: ts.Symbol) => {
  const declarations = property.declarations ?? [];
  return (
    declarations.length > 0 &&
    declarations.every((declaration) => {
      const file = declaration.getSourceFile();
      return program.isSourceFileDefaultLibrary(file) || file.fileName.includes('/@types/node/');
    })
  );
};

function members(type: ts.Type, at: ts.Node, indent: string): string[] {
  return checker
    .getPropertiesOfType(type)
    .filter((property) => !fromPlatform(property))
    .map((property) => {
      const optional = (property.flags & ts.SymbolFlags.Optional) !== 0;
      const readonly = (property.declarations ?? []).some(
        (declaration) =>
          (ts.getCombinedModifierFlags(declaration) & ts.ModifierFlags.Readonly) !== 0,
      );
      const declared = checker.getTypeOfSymbolAtLocation(property, at);
      return `${indent}${readonly ? 'readonly ' : ''}${property.getName()}${optional ? '?' : ''}: ${show(declared, at)}`;
    })
    .sort();
}

function describeExport(symbol: ts.Symbol, at: ts.Node): string[] {
  const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  const name = symbol.getName();
  const lines: string[] = [];
  if (target.flags & ts.SymbolFlags.Class) {
    const instance = checker.getDeclaredTypeOfSymbol(target);
    lines.push(`class ${show(instance, at)}`);
    const constructors = checker
      .getTypeOfSymbolAtLocation(target, at)
      .getConstructSignatures()
      .map((signature) => `  new ${checker.signatureToString(signature, at, FLAGS)}`);
    lines.push(...constructors.sort());
    lines.push(...members(checker.getTypeOfSymbolAtLocation(target, at), at, '  static '));
    lines.push(...members(instance, at, '  '));
  } else if (target.flags & (ts.SymbolFlags.Interface | ts.SymbolFlags.TypeAlias)) {
    const declared = checker.getDeclaredTypeOfSymbol(target);
    const isInterface = (target.flags & ts.SymbolFlags.Interface) !== 0;
    // The alias's own name: the type of `type X = 'a'` prints as `"a"`.
    const parameters = (target.declarations ?? [])
      .flatMap((declaration) =>
        ts.isTypeAliasDeclaration(declaration) ||
        ts.isInterfaceDeclaration(declaration) ||
        ts.isClassDeclaration(declaration)
          ? (declaration.typeParameters ?? []).map((parameter) => parameter.getText())
          : [],
      )
      .join(', ');
    lines.push(
      `${isInterface ? 'interface' : 'type'} ${name}${parameters === '' ? '' : `<${parameters}>`}`,
    );
    // An alias to an object type lists its fields; any other (a union, a function) prints whole.
    if (isInterface || (declared.flags & ts.TypeFlags.Object) !== 0) {
      lines.push(...members(declared, at, '  '));
      for (const signature of declared.getCallSignatures()) {
        lines.push(`  call ${checker.signatureToString(signature, at, FLAGS)}`);
      }
    } else {
      lines.push(
        `  = ${checker.typeToString(declared, at, FLAGS | ts.TypeFormatFlags.InTypeAlias)}`,
      );
    }
  } else if (target.flags & ts.SymbolFlags.Enum) {
    lines.push(`enum ${name}`, ...members(checker.getDeclaredTypeOfSymbol(target), at, '  '));
  } else {
    lines.push(`value ${name}: ${show(checker.getTypeOfSymbolAtLocation(target, at), at)}`);
  }
  return lines;
}

/** One line group per export, sorted by name. */
function apiOf(file: string): string {
  const source = program.getSourceFile(`${root}${file}`);
  if (!source) throw new Error(`${file} is not in the program`);
  const module = checker.getSymbolAtLocation(source);
  if (!module) throw new Error(`${file} exports nothing`);
  const exported = checker
    .getExportsOfModule(module)
    .sort((a, b) => (a.getName() < b.getName() ? -1 : 1));
  const out = exported.flatMap((symbol) => [
    `export ${describeExport(symbol, source)[0]}`,
    ...describeExport(symbol, source).slice(1),
    '',
  ]);
  return `${out.join('\n')}`;
}

describe('the client’s public API', () => {
  it.each([
    ['the library', 'src/index.ts', 'index'],
    ['the Playwright fixture', 'src/playwright.ts', 'playwright'],
  ])('keeps the exports and types of %s', async (_name, file, snapshot) => {
    await expect(apiOf(file)).toMatchFileSnapshot(`../api/${snapshot}.api.txt`);
  });

  it('lists something to compare', () => {
    expect(apiOf('src/index.ts')).toContain('export class SpeechCaptureClient');
  });

  it('covers every entry point of package.json', () => {
    expect(Object.keys(packageJson.exports).sort()).toEqual(['.', './playwright']);
  });
});
