import { orNull } from '#lib/server/or-null.js';
import type { LayoutServerLoad } from './$types';

/** Without a status the header stays and shows "bridge unreachable"; the refresh button retries. */
export const load: LayoutServerLoad = async ({ locals }) => ({
  status: await orNull(locals.bridge.status()),
  local: locals.local,
});
