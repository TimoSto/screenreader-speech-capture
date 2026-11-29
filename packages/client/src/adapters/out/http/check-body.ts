import { checkDto, type DtoOf, type DtoSchema } from '@screenreader-speech-capture/shared';
import { BridgeHttpError, INVALID_RESPONSE } from '../../../domain/errors.js';

/**
 * `body` checked against the contract. A body that doesn't match fails here, at the boundary,
 * with what was wrong, instead of somewhere inside the client.
 */
export function parseBody<S extends DtoSchema>(
  schema: S,
  body: unknown,
  status: number,
  what: string,
): DtoOf<S> {
  const checked = checkDto(schema, body);
  if (checked.ok) return checked.value;
  throw new BridgeHttpError(
    status,
    INVALID_RESPONSE,
    `The bridge answered ${what} with an unexpected body: ${checked.field}: ${checked.message}`,
  );
}
