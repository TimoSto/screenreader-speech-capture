// The shape of the CLI's `--json` output, pinned in `api/cli-output.json`: scripts and agents parse
// it, so a removed or renamed field, a changed type or a removed enum value must not slip into a
// minor release. Every schema is reduced to what a consumer relies on (types, required fields,
// enum values); descriptions and limits are left out, so rewording doesn't fail it.
//
// An intended change updates the file: `pnpm test packages/client/test/cli-json-freeze.test.ts -u`
// (docs/implementation/development.md#the-public-api-and-the---json-output-are-pinned).
import { toJsonSchema } from '@valibot/to-json-schema';
import { describe, expect, it } from 'vitest';
import { CLI_OUTPUT, CliErrorOutput, HelpOutput } from '../src/adapters/in/cli/output.js';

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Keeps only what a consumer relies on, with the keys in a fixed order. */
function reduce(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(reduce);
  if (!isObject(node)) return node;
  const keep: Json = {};
  for (const key of ['type', 'format', 'const', 'enum', 'required']) {
    if (key in node) {
      const value = node[key];
      keep[key] =
        key === 'required' && Array.isArray(value) ? [...(value as string[])].sort() : value;
    }
  }
  if (isObject(node.properties)) {
    keep.properties = Object.fromEntries(
      Object.entries(node.properties)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([name, inner]) => [name, reduce(inner)]),
    );
  }
  for (const key of ['items', 'additionalProperties']) {
    if (key in node) keep[key] = reduce(node[key]);
  }
  for (const key of ['anyOf', 'oneOf', 'allOf', 'prefixItems']) {
    if (Array.isArray(node[key])) keep[key] = (node[key] as unknown[]).map(reduce);
  }
  return keep;
}

const jsonSchema = (schema: Parameters<typeof toJsonSchema>[0]) =>
  reduce(toJsonSchema(schema, { target: 'draft-2020-12', ignoreActions: ['check'] }));

/** A `$ref` would reduce to nothing: the check would stop seeing what it points to. */
const hasRef = (shapes: unknown) => JSON.stringify(shapes).includes('$ref');

describe('the CLI’s --json output', () => {
  it('keeps the shape of every command, the error and --help', async () => {
    const shapes = {
      error: jsonSchema(CliErrorOutput),
      help: jsonSchema(HelpOutput),
      commands: Object.fromEntries(
        Object.entries(CLI_OUTPUT)
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([name, schema]) => [name, jsonSchema(schema)]),
      ),
    };
    expect(hasRef(shapes)).toBe(false);
    await expect(`${JSON.stringify(shapes, null, 2)}\n`).toMatchFileSnapshot(
      '../api/cli-output.json',
    );
  });
});
