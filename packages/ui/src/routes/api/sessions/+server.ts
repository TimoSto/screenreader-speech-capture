import { error, json } from '@sveltejs/kit';
import { checkDto, StartSessionRequestSchema } from '@screenreader-speech-capture/shared';
import type { RouteAnswers } from '#lib/core/routes.js';
import type { RequestHandler } from './$types';

/** Starts a session (`{ name, run? }`); the bridge ends the previous one. */
export const POST: RequestHandler = async ({ request, locals }) => {
  const body: unknown = await request.json().catch(() => undefined);
  const checked = checkDto(StartSessionRequestSchema, body);
  if (!checked.ok) error(400, `Invalid session at ${checked.field}: ${checked.message}`);
  const started = await locals.bridge.startSession(checked.value);
  return json(started satisfies RouteAnswers['POST /api/sessions'], { status: 201 });
};
