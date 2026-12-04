import { json } from '@sveltejs/kit';
import type { RouteAnswers } from '#lib/core/routes.js';
import type { RequestHandler } from './$types';

/** The header's status read: the browser asks the BFF, the BFF asks the bridge. */
export const GET: RequestHandler = async ({ locals }) => {
  const status = await locals.bridge.status();
  return json(status satisfies RouteAnswers['GET /api/status']);
};
