import { bridgeHost } from '#lib/core/instructions.js';
import { externalIPv4 } from '#lib/server/external-ipv4.js';
import { orNull } from '#lib/server/or-null.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  // Where the HTTP API listens: the instructions for the test machine fill it in. Without it they
  // show the defaults.
  const config = await orNull(locals.bridge.config('active'));
  if (config === null) return { http: null, host: null };
  return { http: config.http, host: bridgeHost(config.http.host, externalIPv4()) };
};
