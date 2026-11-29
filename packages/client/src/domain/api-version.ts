import { IncompatibleBridgeError } from './errors.js';

/** The numbers of a `<major>.<minor>` API version, `undefined` if it isn't one. */
function parse(version: string): { major: number; minor: number } | undefined {
  const match = /^(\d+)\.(\d+)$/.exec(version);
  return match ? { major: Number(match[1]), minor: Number(match[2]) } : undefined;
}

/**
 * Throws {@link IncompatibleBridgeError} unless the bridge's API has the client's major version
 * (docs/usage/http-api.md#versioning). Any minor version is accepted, older or newer: the bridge and
 * the client are released separately. Newer ones only add; a call that needs more than an older one
 * has fails and says so ({@link isOlderApi}).
 */
export function checkApiVersion(bridgeApiVersion: string, clientApiVersion: string): void {
  const bridge = parse(bridgeApiVersion);
  if (bridge === undefined || bridge.major !== parse(clientApiVersion)?.major) {
    throw new IncompatibleBridgeError(bridgeApiVersion, clientApiVersion);
  }
}

/** Whether the bridge has the major version of `needed` but an older minor one. */
export function isOlderApi(bridgeApiVersion: string, needed: string): boolean {
  const bridge = parse(bridgeApiVersion);
  const wanted = parse(needed);
  return (
    bridge !== undefined &&
    wanted !== undefined &&
    bridge.major === wanted.major &&
    bridge.minor < wanted.minor
  );
}
