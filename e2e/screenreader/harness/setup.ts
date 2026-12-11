// The page objects of Setup.
import type { Keys } from './keys.js';
import { nvda } from './nvda.js';

/**
 * From the top, the landmark key until the "Speech test" landmark, the fifth (after "Pages", the
 * main area, "Setup" and "Status"), then `Tab` to Listen. Returns that `Tab`.
 */
export async function tabToListen({ recordKeys, walkTo }: Keys) {
  await recordKeys(nvda.top);
  await walkTo(nvda.nextLandmark, /^Speech test\b/, { max: 5 });
  return recordKeys(nvda.tab);
}
