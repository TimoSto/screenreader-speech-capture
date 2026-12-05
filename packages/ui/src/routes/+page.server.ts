import { getSessions } from '#lib/remote/sessions.remote.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
  try {
    // Awaiting it here also puts the query's answer into the page for the browser's
    // `getSessions()`.
    // `now` is where a live session's duration ends; sending it makes server and first client
    // render agree.
    return { sessions: await getSessions(), now: Date.now() };
  } catch {
    // The pane starts empty and fills in once the store reaches the bridge.
    return { sessions: null, now: Date.now() };
  }
};
