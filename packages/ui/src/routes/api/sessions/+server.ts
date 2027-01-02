import { error, json } from '@sveltejs/kit';
import { checkDto, StartSessionRequestSchema } from '@screenreader-speech-capture/shared';
import type { RouteAnswers } from '#lib/core/routes.js';
import { readSessionsState } from '#lib/server/sessions-state.js';
import type { RequestHandler } from './$types';

/** The sessions list, which the Monitor reads again every few seconds. */
export const GET: RequestHandler = async ({ locals }) => {
  const state = await readSessionsState(locals.bridge);
  return json(state satisfies RouteAnswers['GET /api/sessions']);
};

/** Starts a session (`{ name, run? }`) if none is current: the UI never ends one by starting another. */
export const POST: RequestHandler = async ({ request, locals }) => {
  const body: unknown = await request.json().catch(() => undefined);
  const checked = checkDto(StartSessionRequestSchema, body);
  if (!checked.ok) error(400, `Invalid session at ${checked.field}: ${checked.message}`);
  const started = await locals.bridge.startSession({ ...checked.value, replace: false });
  return json(started satisfies RouteAnswers['POST /api/sessions'], { status: 201 });
};
