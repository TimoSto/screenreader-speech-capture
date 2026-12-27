// Reduces a JSON Schema to one line per field, for the tests that pin the API
// (`freeze.test.ts`, `freeze-requests.test.ts`).

const LIMITS = new Set([
  'minimum',
  'maximum',
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
  'pattern',
]);

/** Keywords that check nothing. */
const PROSE = new Set(['$schema', 'description', 'examples', 'title', 'default']);

/** Keywords with schemas of their own, which get their own lines. */
const NESTED = new Set(['properties', 'required', 'items', 'anyOf', 'oneOf']);

/** The parts of a JSON Schema the walk looks at. */
interface Node {
  [keyword: string]: unknown;
  $ref?: string;
  type?: string;
  required?: string[];
  properties?: Record<string, Node>;
  items?: Node;
  additionalProperties?: Node | boolean;
  anyOf?: Node[];
  oneOf?: Node[];
}

/** A schema's checks as one line. An unknown keyword shows up rather than being left out. */
function line(node: Node, limits: boolean): string {
  if (node.$ref !== undefined) return `-> ${node.$ref.replace('#/components/schemas/', '')}`;
  if (node.anyOf) return node.anyOf.map((inner) => line(inner, limits)).join(' | ');
  const rest = Object.entries(node)
    .filter(([key]) => key !== 'type' && !PROSE.has(key) && !NESTED.has(key))
    .filter(([key]) => limits || !LIMITS.has(key))
    // A schema for the other keys gets its own line.
    .filter(
      ([key]) => key !== 'additionalProperties' || typeof node.additionalProperties !== 'object',
    )
    .map(([key, value]) => `${key}=${JSON.stringify(value)}`);
  const words = [...(node.type ? [node.type] : []), ...(node.oneOf ? ['oneOf'] : []), ...rest];
  return words.join(' ') || 'anything';
}

/** `schema` and every field in it by path, each as one line; without `limits`, only types and enums. */
export function schemaLines(name: string, schema: unknown, limits = true): Record<string, string> {
  const lines: Record<string, string> = {};
  const walk = (node: Node, path: string): void => {
    for (const [field, inner] of Object.entries(node.properties ?? {})) {
      const optional = node.required?.includes(field) ? '' : ', optional';
      lines[`${path}.${field}`] = line(inner, limits) + optional;
      walk(inner, `${path}.${field}`);
    }
    if (node.items) {
      lines[`${path}[]`] = line(node.items, limits);
      walk(node.items, `${path}[]`);
    }
    if (typeof node.additionalProperties === 'object') {
      lines[`${path}.*`] = line(node.additionalProperties, limits);
      walk(node.additionalProperties, `${path}.*`);
    }
    for (const inner of node.anyOf ?? []) walk(inner, path);
    node.oneOf?.forEach((inner, i) => {
      lines[`${path}(${i})`] = line(inner, limits);
      walk(inner, `${path}(${i})`);
    });
  };
  lines[name] = line(schema as Node, limits);
  walk(schema as Node, name);
  return lines;
}
