import { error, json } from '@sveltejs/kit';
import { checkDto, KeysRequestSchema } from '@screenreader-speech-capture/shared';
import type { RouteAnswers } from '#lib/core/routes.js';
import type { RequestHandler } from './$types';

/**
 * Presses keys (`{ keys, capture? }`) on the bridge's machine. With `capture` it answers with the
 * speech they caused; a browser that gives up ends the bridge's capture too. Nothing else of the
 * request goes on.
 */
export const POST: RequestHandler = async ({ request, locals }) => {
  const body: unknown = await request.json().catch(() => undefined);
  const checked = checkDto(KeysRequestSchema, body);
  if (!checked.ok) error(400, `Invalid keys at ${checked.field}: ${checked.message}`);
  const { keys, capture } = checked.value;
  if (capture === undefined) {
    await locals.bridge.pressKeys(keys);
    return new Response(null, { status: 204 });
  }
  const answer = await locals.bridge.captureKeys(keys, capture, request.signal);
  return json(answer satisfies RouteAnswers['POST /api/input/keys']);
};
