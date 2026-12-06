import { networkInterfaces } from 'node:os';
import { bridgeHost } from '#lib/core/instructions.js';
import type { PageServerLoad } from './$types';

/** The machine's external IPv4 addresses: the UI is served from the bridge's own process. */
function externalIPv4(): string[] {
  return Object.values(networkInterfaces())
    .flatMap((infos) => infos ?? [])
    .filter((info) => info.family === 'IPv4' && !info.internal)
    .map((info) => info.address);
}

export const load: PageServerLoad = async ({ locals }) => {
  try {
    // Where the HTTP API listens: the instructions for the test machine fill it in.
    const { http } = await locals.bridge.config('active');
    return { http, host: bridgeHost(http.host, externalIPv4()) };
  } catch {
    // The instructions show the defaults.
    return { http: null, host: null };
  }
};
