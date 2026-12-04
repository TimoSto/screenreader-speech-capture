import type { RequestHandler } from './$types';

/** Ends the session, if it is the current one (nothing happens otherwise). */
export const POST: RequestHandler = async ({ params, locals }) => {
  await locals.bridge.endSession(params.id);
  return new Response(null, { status: 204 });
};
