// The page objects of Setup.
import type { Keys } from './keys.js';
import { pageKeys } from './page-keys.js';

/**
 * From the top, the landmark key until the "Speech test" landmark, the fifth (after "Pages", the
 * main area, "Setup" and "Status"), then `Tab` to Listen. Returns that `Tab`.
 */
export async function tabToListen({ recordKeys, walkTo, keys }: Keys) {
  await recordKeys(keys.top);
  await walkTo(keys.nextLandmark, /^Speech test\b/, { max: 5 });
  return recordKeys(pageKeys.tab);
}
