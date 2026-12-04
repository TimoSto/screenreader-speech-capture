import { parseApiVersion } from '../../../domain/api-version.js';

/**
 * The API version since which a bridge has what the client depends on
 * (docs/usage/http-api.md#versioning). Code asks by name, so the numbers are only here.
 */
export const API_SINCE = {
  sessions: '1.3',
  /** `replaced` in the answer to a session start. */
  replacedSession: '1.10',
  nativeInput: '1.14',
  /** `outsideEntries` in the session list, which the client's contract requires. */
  outsideEntries: '1.15',
  deleteSession: '1.16',
  inputCapture: '1.19',
  latestMarker: '1.20',
  focusWindow: '1.21',
  /** The `X-SR-Speech-Api-Version` header on every answer. */
  versionHeader: '1.22',
  activeSession: '1.23',
  /** `input` in the status. */
  inputStatus: '1.24',
  numpadKeys: '1.30',
  /** `expectedTarget` of a key request. */
  expectedTarget: '1.32',
  /** `mark` of a click or key request. */
  inputMark: '1.34',
} as const;

export type ApiFeature = keyof typeof API_SINCE;

/** Whether the bridge has the major version of `needed` but an older minor one. */
export function isOlderApi(bridgeApiVersion: string, needed: string): boolean {
  const bridge = parseApiVersion(bridgeApiVersion);
  const wanted = parseApiVersion(needed);
  return (
    bridge !== undefined &&
    wanted !== undefined &&
    bridge.major === wanted.major &&
    bridge.minor < wanted.minor
  );
}

/**
 * Whether the bridge can send keys only while a browser it started is in front: it knows
 * `expectedTarget` and can read the windows (`BridgeStatus.input.guardKeys`).
 */
export function canGuardKeys(apiVersion: string, focusAvailable: boolean): boolean {
  return !isOlderApi(apiVersion, API_SINCE.expectedTarget) && focusAvailable;
}
