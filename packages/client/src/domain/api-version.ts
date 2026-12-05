import { IncompatibleBridgeError } from './errors.js';

/** The numbers of a `<major>.<minor>` API version, `undefined` if it isn't one. */
export function parseApiVersion(version: string): { major: number; minor: number } | undefined {
  const match = /^(\d+)\.(\d+)$/.exec(version);
  return match ? { major: Number(match[1]), minor: Number(match[2]) } : undefined;
}

/**
 * Throws {@link IncompatibleBridgeError} unless the bridge's API has the client's major version
 * (docs/usage/http-api.md#versioning). Any minor version is accepted, older or newer: the bridge
 * and the client are released separately. Newer minor versions only add things; a call that needs
 * more than an older bridge has fails and says so (`adapters/out/http/older-bridges.ts`).
 */
export function checkApiVersion(bridgeApiVersion: string, clientApiVersion: string): void {
  const bridge = parseApiVersion(bridgeApiVersion);
  if (bridge === undefined || bridge.major !== parseApiVersion(clientApiVersion)?.major) {
    throw new IncompatibleBridgeError(bridgeApiVersion, clientApiVersion);
  }
}
