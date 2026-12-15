import type { SessionsState } from '#lib/core/sessions.js';
import type { BridgeApi } from './bridge-api.js';

/**
 * The sessions list with the time it was read. The UI's server runs in the bridge's process, so its
 * clock is the bridge's. The Monitor's load and the sessions route both read it.
 */
export async function readSessionsState(bridge: BridgeApi): Promise<SessionsState> {
  const list = await bridge.sessions();
  return { ...list, now: Date.now() };
}
