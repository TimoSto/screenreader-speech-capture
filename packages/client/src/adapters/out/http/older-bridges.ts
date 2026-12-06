// What it takes to work with a bridge of an older API (docs/usage/http-api.md#versioning). Bridges
// before API 1.31 are not supported: no released one is that old.
import { isOlderApi, API_SINCE } from './api-features.js';
import { httpError } from './http-error.js';

/**
 * `request` without `mark: false` for a bridge, speaking `bridge` (`null`: it sends no version),
 * that doesn't know the field: it would refuse the input, and adds no marker anyway.
 */
export function dropUnknownMark<T extends { mark?: boolean | undefined }>(
  request: T,
  bridge: string | null,
): T {
  if (bridge !== null && !isOlderApi(bridge, API_SINCE.inputMark)) return request;
  return { ...request, mark: undefined };
}

/**
 * Throws unless the bridge, which speaks `bridge` (`null`: it sends no version), knows
 * `expectedTarget`: one before API 1.32 ignores unknown fields and would send the keys to any
 * window.
 */
export function checkKeyGuard(bridge: string | null): void {
  const needed = API_SINCE.expectedTarget;
  if (bridge !== null && !isOlderApi(bridge, needed)) return;
  const speaks = bridge === null ? 'an unknown API version' : `API ${bridge}`;
  throw httpError(
    409,
    'WRONG_WINDOW',
    `The bridge speaks ${speaks}, and expectedTarget needs API ${needed} or later: update the ` +
      'bridge. No key was sent',
  );
}
