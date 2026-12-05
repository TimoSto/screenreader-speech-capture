// What it takes to work with a bridge of an older API (docs/usage/http-api.md#versioning).
import { API_VERSION, NUMPAD_KEYS, parseKeyChord } from '@screenreader-speech-capture/shared';
import { API_SINCE, isOlderApi } from './api-features.js';
import { INVALID_RESPONSE, type BridgeHttpError } from '../../../domain/errors.js';
import { httpError } from './http-error.js';

/**
 * The API versions a request needs, by the way an older bridge fails it
 * (docs/usage/http-api.md#versioning).
 */
export interface Needs {
  /** The endpoint exists since: older answers `404 NOT_FOUND`. */
  endpoint?: string;
  /** A parameter or field is known since: older answers `400` naming it. */
  fields?: Readonly<Record<string, string>>;
  /** The answer has this shape since: an older one doesn't match the contract. */
  answer?: string;
}

/** `session=active`, the one value of the parameter that came late. */
export const activeSession = (session: unknown): Readonly<Record<string, string>> =>
  session === 'active' ? { session: API_SINCE.activeSession } : {};

export const INPUT_NEEDS: Needs = { endpoint: API_SINCE.nativeInput };
export const CAPTURE_NEEDS: Needs = {
  endpoint: API_SINCE.nativeInput,
  fields: { capture: API_SINCE.inputCapture },
  answer: API_SINCE.inputCapture,
};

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

/** `needs` of a key request: an older bridge refuses the `keys` that name a numpad key. */
export function keyNeeds(needs: Needs, keys: string | readonly string[]): Needs {
  const numpad = (typeof keys === 'string' ? [keys] : keys).some((chord) => {
    const parsed = parseKeyChord(chord);
    return parsed.ok && (NUMPAD_KEYS as readonly string[]).includes(parsed.chord.key);
  });
  return numpad ? { ...needs, fields: { ...needs.fields, keys: API_SINCE.numpadKeys } } : needs;
}

/** The 400 of a bridge that doesn't know the `session` parameter of the request. */
export function refusesParameter(error: BridgeHttpError): boolean {
  return (
    error.status === 400 &&
    error.details?.['field'] === 'session' &&
    error.message.includes('unknown query parameter')
  );
}

/** The API version `error` shows to be missing, if the request says it can fail that way. */
export function neededFor(error: BridgeHttpError, needs: Needs | undefined): string | undefined {
  if (error.code === INVALID_RESPONSE) return needs?.answer;
  if (error.status === 404 && error.code === 'NOT_FOUND') return needs?.endpoint;
  const field = error.details?.['field'];
  if (error.status !== 400 || typeof field !== 'string') return undefined;
  const fields = needs?.fields ?? {};
  return Object.hasOwn(fields, field) ? fields[field] : undefined;
}

/** `error` with the hint to update the bridge, which speaks `bridge` and lacks API `needed`. */
export function updateNeeded(
  error: BridgeHttpError,
  bridge: string,
  needed: string,
  /** Added to the hint. */
  then = '',
): BridgeHttpError {
  return httpError(error.status, error.code, error.reason, {
    details: error.details,
    hint:
      `The bridge speaks API ${bridge}, this client API ${API_VERSION}, and this call needs ` +
      `API ${needed} or later: update the bridge${then}`,
  });
}

/**
 * Throws unless the bridge, which speaks `bridge` (`null`: it sends no version), knows
 * `expectedTarget`: one before API 1.25 ignores unknown fields and would send the keys to any
 * window.
 */
export function checkKeyGuard(bridge: string | null): void {
  const needed = API_SINCE.expectedTarget;
  if (bridge !== null && !isOlderApi(bridge, needed)) return;
  const speaks = bridge === null ? `an API before ${API_SINCE.versionHeader}` : `API ${bridge}`;
  throw httpError(
    409,
    'WRONG_WINDOW',
    `The bridge speaks ${speaks}, and expectedTarget needs API ${needed} or later: update the ` +
      'bridge. No key was sent',
  );
}
