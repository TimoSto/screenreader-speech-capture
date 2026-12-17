import { describe, expect, it } from 'vitest';
import { PARAMETERS, PATHS } from '../../shared/src/openapi/spec.js';
import { API_SCHEMAS } from '../../shared/src/schemas.js';
import { HttpServer } from '../src/adapters/in/http/http-server.js';
import { MemoryLogger } from './fakes.js';

// What each route accepts must be what the OpenAPI spec documents: the bridge refuses everything
// else, so a difference is an undocumented parameter or a documented one that answers 400.

/** Never started, so no port is called (`never` fits every port type). */
const unused = {} as never;
const server = new HttpServer({
  speech: unused,
  waits: unused,
  status: unused,
  config: unused,
  sessions: unused,
  input: unused,
  captures: unused,
  focus: unused,
  logger: new MemoryLogger(),
});

interface Parameter {
  name?: string;
  in?: string;
  $ref?: string;
}

interface Operation {
  parameters?: Parameter[];
  requestBody?: { content: { 'application/json': { schema: { $ref: string } } } };
  responses: Record<string, unknown>;
}

const refName = (ref: string) => ref.slice(ref.lastIndexOf('/') + 1);

const operations = Object.entries(PATHS as Record<string, Record<string, Operation>>).flatMap(
  ([path, methods]) =>
    Object.entries(methods).map(([method, operation]) => ({
      route: `${method.toUpperCase()} ${path}`,
      operation,
    })),
);

describe('request contract', () => {
  it('documents the query parameters and body of every route, and no others', () => {
    const documented = operations.map(({ route, operation }) => {
      const parameters = (operation.parameters ?? []).map((parameter) =>
        parameter.$ref === undefined
          ? parameter
          : (PARAMETERS as Record<string, Parameter>)[refName(parameter.$ref)]!,
      );
      const body = operation.requestBody?.content['application/json'].schema.$ref;
      return {
        route,
        query: parameters
          .filter((p) => p.in === 'query')
          .map((p) => p.name!)
          .sort(),
        body: body === undefined ? null : refName(body),
      };
    });
    const accepted = server.routes().map(({ method, path, accepts }) => ({
      route: `${method} ${path}`,
      query: [...(accepts.query ?? [])].sort(),
      body:
        accepts.body === undefined
          ? null
          : (Object.entries(API_SCHEMAS).find(
              ([, schema]) => (schema as unknown) === accepts.body?.schema,
            )?.[0] ?? 'not in API_SCHEMAS'),
    }));
    const byRoute = (a: { route: string }, b: { route: string }) => a.route.localeCompare(b.route);
    expect(accepted.sort(byRoute)).toEqual(documented.sort(byRoute));
  });

  it.each(operations)('documents 400 for $route', ({ operation }) => {
    expect(Object.keys(operation.responses)).toContain('400');
  });
});
