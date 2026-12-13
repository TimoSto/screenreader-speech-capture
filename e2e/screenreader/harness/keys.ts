// Getting around a page of the UI by key, as a screen reader user does (e2e/README.md#screen-reader).
// What only one page has is in that page's `harness/<area>.ts`.
import type { Page } from '@playwright/test';
import type {
  NativeInputFixtures,
  RecordKeys,
  SayPattern,
  ScreenReaderKeys,
} from '@screenreader-speech-capture/client/playwright';
import { expect, PAGE_LOAD } from './fixtures.js';
import { pageKeys } from './page-keys.js';

/** The fixtures that press keys. */
export type Keys = Pick<NativeInputFixtures, 'recordKeys' | 'walkTo'> & {
  keys: ScreenReaderKeys;
};

/** From the top, `Tab` until `until`; returns that `Tab`. */
export async function tabTo({ recordKeys, walkTo, keys }: Keys, until: SayPattern) {
  await recordKeys(keys.top);
  return walkTo(pageKeys.tab, until);
}

/**
 * From the top, the landmark key until `landmark` (at most 4 landmarks), then `Tab` until `until`
 * (at most `max`); returns that `Tab`.
 */
export async function tabIn(
  { recordKeys, walkTo, keys }: Keys,
  landmark: SayPattern,
  until: SayPattern,
  { max }: { max?: number } = {},
) {
  await recordKeys(keys.top);
  await walkTo(keys.nextLandmark, landmark, { max: 4 });
  return walkTo(pageKeys.tab, until, { max });
}

/** From the top, the heading key until `heading`. */
export async function toHeading({ recordKeys, walkTo, keys }: Keys, heading: SayPattern) {
  await recordKeys(keys.top);
  await walkTo(keys.nextHeading, heading);
}

/** `Enter` on a link to another page: what is said until the new page has been read. */
export async function follow({ recordKeys }: Keys, page: Page, url: RegExp) {
  const followed = await recordKeys(pageKeys.enter, PAGE_LOAD);
  await expect(page).toHaveURL(url);
  return followed;
}

/**
 * Switches NVDA to its other mode, runs `fn`, and switches back, also when `fn` fails. From browse
 * mode, which a page is in after loading, `fn` runs in focus mode, where keys such as the arrows
 * reach the page. From focus mode, which NVDA switches to by itself in a dialog or a list, `fn` runs
 * in browse mode, where quick navigation keys such as `h` work. The switch is only a sound, so
 * neither the fixture nor this helper can tell which mode NVDA is in: say at the call site which
 * mode `fn` needs. NVDA only: JAWS has no such toggle, so under JAWS `keys.toggleMode` throws
 * `ScreenReaderKeyError` (docs/usage/nvda-and-jaws.md#keys-and-moving).
 */
export async function inOtherMode<T>(
  recordKeys: RecordKeys,
  keys: ScreenReaderKeys,
  fn: () => Promise<T>,
): Promise<T> {
  await recordKeys(keys.toggleMode);
  try {
    return await fn();
  } finally {
    await recordKeys(keys.toggleMode);
  }
}
