import { networkInterfaces } from 'node:os';
import { bridgeHost } from '#lib/core/instructions.js';
import { orNull } from '#lib/server/or-null.js';
import type { PageServerLoad } from './$types';

/** The machine's external IPv4 addresses: the UI is served from the bridge's own process. */
function externalIPv4(): string[] {
  return Object.values(networkInterfaces())
    .flatMap((infos) => infos ?? [])
    .filter((info) => info.family === 'IPv4' && !info.internal)
    .map((info) => info.address);
}

export const load: PageServerLoad = async ({ locals }) => {
  // Where the HTTP API listens: the instructions for the test machine fill it in. Without it they
  // show the defaults.
  const config = await orNull(locals.bridge.config('active'));
  if (config === null) return { http: null, host: null };
  return { http: config.http, host: bridgeHost(config.http.host, externalIPv4()) };
};
