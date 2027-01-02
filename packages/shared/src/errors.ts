import * as v from 'valibot';

/** Stable, machine-readable error codes (docs/usage/http-api.md#errors). */
export const ERROR_CODES = [
  'INVALID_REQUEST',
  'NOT_FOUND',
  'FORBIDDEN',
  'INPUT_DISABLED',
  'FOCUS_FAILED',
  'WRONG_WINDOW',
  'CONFIG_FILE_UNUSABLE',
  'SESSION_RUNNING',
  'SERVICE_UNAVAILABLE',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'INTERNAL',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export const ERROR_STATUS: Record<ErrorCode, number> = {
  INVALID_REQUEST: 400,
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  INPUT_DISABLED: 409,
  FOCUS_FAILED: 409,
  WRONG_WINDOW: 409,
  CONFIG_FILE_UNUSABLE: 409,
  SESSION_RUNNING: 409,
  SERVICE_UNAVAILABLE: 503,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  INTERNAL: 500,
};

export const ErrorCodeSchema = v.pipe(
  v.picklist(ERROR_CODES),
  v.description('Stable, machine-readable. New codes may be added in minor versions.'),
);

export const ErrorBodySchema = v.pipe(
  v.object({
    error: v.object({
      code: ErrorCodeSchema,
      message: v.string(),
      details: v.optional(v.record(v.string(), v.unknown())),
    }),
  }),
  v.description(
    'Body of every error response. HTTP status per code: `INVALID_REQUEST` 400, `FORBIDDEN` ' +
      '403, `INPUT_DISABLED` 409, `FOCUS_FAILED` 409 (since 1.21), `WRONG_WINDOW` 409 (since ' +
      '1.32), `CONFIG_FILE_UNUSABLE` 409 (since 1.41; `details.file`, and `details.field` for an ' +
      'invalid setting in it), `SESSION_RUNNING` 409 (since 1.46; `details.session`), `NOT_FOUND` 404 (`details` names what was not found: `endpoint` for an unknown ' +
      'one (since 1.28; WebSocket since 1.35), `session` (an `id`, or `current` since 1.35) or ' +
      '`target` of a window (since 1.35)), `PAYLOAD_TOO_LARGE` 413 and `UNSUPPORTED_MEDIA_TYPE` 415 (both since 1.36, ' +
      '`details.field` `body` / `content-type`), `SERVICE_UNAVAILABLE` 503, `INTERNAL` 500.',
  ),
);

/** Body of every error response. */
export type ErrorBodyDto = v.InferOutput<typeof ErrorBodySchema>;

/**
 * An error body as a client must accept it: like `ErrorBodySchema`, but with any `code`, since
 * new codes may come in minor versions.
 */
export const AnyErrorBodySchema = v.object({
  error: v.object({
    code: v.string(),
    message: v.string(),
    details: v.optional(v.record(v.string(), v.unknown())),
  }),
});
