import { parseCollapsed, SESSIONS_PANE_COOKIE } from '#lib/core/sessions-pane.js';
import { orNull } from '#lib/server/or-null.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, cookies }) => ({
  // Without a list the pane starts empty and fills in once the store reaches the bridge.
  sessions: await orNull(locals.bridge.sessions()),
  // Where a live session's duration ends; sending it makes server and first client render agree.
  now: Date.now(),
  paneCollapsed: parseCollapsed(cookies.get(SESSIONS_PANE_COOKIE)),
});
