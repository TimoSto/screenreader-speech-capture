import { PlaywrightVersionError } from './errors.js';

/** `1.65` of `1.65.1`: what Playwright's server compares. `undefined` if it isn't a version. */
function majorMinor(version: string): string | undefined {
  return /^(\d+\.\d+)\.\d+/.exec(version)?.[1];
}

/**
 * Throws {@link PlaywrightVersionError} if Playwright's server (on `server`) would refuse a client
 * on `local`: major and minor must match, the patch may differ
 * (docs/usage/playwright-server.md#version).
 */
export function checkPlaywrightVersion(server: string, local: string): void {
  const [theirs, ours] = [majorMinor(server), majorMinor(local)];
  if (theirs !== undefined && ours !== undefined && theirs !== ours) {
    throw new PlaywrightVersionError(server, local);
  }
}
