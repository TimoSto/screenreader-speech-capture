// The page objects of Setup.
import { LANDMARK_MAX, type Keys } from './keys.js';
import { pageKeys } from './page-keys.js';

/**
 * From the top, the landmark key until the "Speech test" landmark, the last one (after "Pages", the
 * main area, "Setup" and "Status"), then `Tab` to Listen. Returns that `Tab`.
 */
export async function tabToListen({ recordKeys, walkTo, keys }: Keys) {
  await recordKeys(keys.top);
  await walkTo(keys.nextLandmark, /^Speech test\b/, { max: LANDMARK_MAX });
  return recordKeys(pageKeys.tab);
}
