import { readConfigState } from '#lib/server/config-state.js';
import { orNull } from '#lib/server/or-null.js';
import type { PageServerLoad } from './$types';

/** Without a config the browser reads it again, and reports it if that fails too. */
export const load: PageServerLoad = async ({ locals }) => ({
  config: await orNull(readConfigState(locals.bridge)),
});
