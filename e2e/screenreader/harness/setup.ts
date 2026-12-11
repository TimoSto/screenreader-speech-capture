// The page objects of Setup.
import type { Keys } from './keys.js';
import { nvda } from './nvda.js';

/** To the "Speech test" landmark, then `Tab` to Listen. Returns that `Tab`. */
export async function tabToListen({ recordKeys, walkTo }: Keys) {
  await recordKeys(nvda.top);
  await walkTo(nvda.nextLandmark, /^Speech test\b/);
  return recordKeys(nvda.tab);
}
