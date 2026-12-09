import { json } from '@sveltejs/kit';
import type { RouteAnswers } from '#lib/core/routes.js';
import { scopeParam } from '#lib/server/scope.js';
import type { RequestHandler } from './$types';

/**
 * One page of a scope's speech (`?session=<id|none>&since=<seq>&limit=<n>`), oldest first. `since`
 * and `limit` go on as they are: the bridge checks them, and its `400` comes back.
 */
export const GET: RequestHandler = async ({ url, locals }) => {
  const answer = await locals.bridge.speech(scopeParam(url), {
    since: url.searchParams.get('since'),
    limit: url.searchParams.get('limit'),
  });
  return json(answer satisfies RouteAnswers['GET /api/speech']);
};

/**
 * Clears the speech of the current session or of `none` (`?session=<id|none>`); it keeps running.
 * Without `session`, wipes all speech and all ended sessions; the current session stays, empty.
 */
export const DELETE: RequestHandler = async ({ url, locals }) => {
  await locals.bridge.clearSpeech(scopeParam(url));
  return new Response(null, { status: 204 });
};
