import { SR_BRIDGE_API_URL } from '$app/env/private';
import type { RequestEvent } from '@sveltejs/kit';
import { createBridgeApi, type BridgeApi } from './bridge-api.js';

/** The bridge API of this deployment, at `SR_BRIDGE_API_URL` (`src/env.ts`). */
export function bridgeApiFromEnv(fetchFn: RequestEvent['fetch']): BridgeApi {
  return createBridgeApi(SR_BRIDGE_API_URL, fetchFn);
}
