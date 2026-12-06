// The spec's endpoints as a list, for tests that bind the bridge's callers (client, UI) to it:
// the answer schemas a route may have are the ones its 2xx responses refer to.
import { API_SCHEMAS } from '../schemas.js';
import { PATHS } from './spec.js';

export interface SpecRoute {
  /** Upper case. */
  method: string;
  /** As in the spec: without the API prefix and without a query. */
  path: string;
  /** The schemas the success responses (2xx) name, as in `API_SCHEMAS`; none for `204` or a stream. */
  answers: readonly string[];
}

/** Every `#/components/schemas/<name>` anywhere in `value`. */
function schemaNames(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(schemaNames);
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) =>
    key === '$ref' && typeof inner === 'string' && inner.startsWith('#/components/schemas/')
      ? [inner.slice('#/components/schemas/'.length)]
      : schemaNames(inner),
  );
}

export function specRoutes(): SpecRoute[] {
  const paths = PATHS as Record<string, Record<string, { responses: Record<string, unknown> }>>;
  return Object.entries(paths).flatMap(([path, operations]) =>
    Object.entries(operations).map(([method, { responses }]) => ({
      method: method.toUpperCase(),
      path,
      answers: [
        ...new Set(
          Object.entries(responses)
            .filter(([status]) => status.startsWith('2'))
            .flatMap(([, response]) => schemaNames(response)),
        ),
      ],
    })),
  );
}

/** The name of `schema` in `API_SCHEMAS`, `undefined` for a schema that isn't part of the API. */
export function schemaName(schema: unknown): string | undefined {
  return Object.entries(API_SCHEMAS).find(([, listed]) => listed === schema)?.[0];
}
