/**
 * `<major>.<minor>` of the HTTP API. Minor versions only add things, with the exceptions in
 * docs/usage/http-api.md#versioning. Within a major version the enums of the answers never grow
 * (`openapi/freeze.test.ts`).
 */
export const API_VERSION = '1.31';

/** Path prefix of every API route. */
export const API_PREFIX = '/api/v1';

/**
 * Response header with {@link API_VERSION} on every answer under {@link API_PREFIX} (since 1.22),
 * so a client checks the version on each answer instead of asking `GET /status` first.
 */
export const API_VERSION_HEADER = 'X-SR-Speech-Api-Version';
