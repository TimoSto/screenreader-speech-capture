// Getting around a page of the UI by key, as a screen reader user does (e2e/README.md#screen-reader).
// What only one page has is in that page's `harness/<area>.ts`.
import type { Page } from '@playwright/test';
import type {
  NativeInputFixtures,
  RecordKeys,
  SayPattern,
} from '@screenreader-speech-capture/client/playwright';
import { expect, PAGE_LOAD } from './fixtures.js';
import { nvda } from './nvda.js';

/** The fixtures that press keys. */
export type Keys = Pick<NativeInputFixtures, 'recordKeys' | 'walkTo'>;

/** From the top, `Tab` until `until`; returns that `Tab`. */
export async function tabTo({ recordKeys, walkTo }: Keys, until: SayPattern) {
  await recordKeys(nvda.top);
  return walkTo(nvda.tab, until);
}

/**
 * From the top, the landmark key until `landmark` (at most 4 landmarks), then `Tab` until `until`
 * (at most `max`); returns that `Tab`.
 */
export async function tabIn(
  { recordKeys, walkTo }: Keys,
  landmark: SayPattern,
  until: SayPattern,
  { max }: { max?: number } = {},
) {
  await recordKeys(nvda.top);
  await walkTo(nvda.nextLandmark, landmark, { max: 4 });
  return walkTo(nvda.tab, until, { max });
}

/** From the top, the heading key until `heading`. */
export async function toHeading({ recordKeys, walkTo }: Keys, heading: SayPattern) {
  await recordKeys(nvda.top);
  await walkTo(nvda.nextHeading, heading);
}

/** `Enter` on a link to another page: what is said until the new page has been read. */
export async function follow({ recordKeys }: Keys, page: Page, url: RegExp) {
  const followed = await recordKeys(nvda.enter, PAGE_LOAD);
  await expect(page).toHaveURL(url);
  return followed;
}

/**
 * Runs `fn` in NVDA's focus mode, where keys such as the arrows reach the page, then switches back,
 * also when `fn` fails. Call it in browse mode, which a page is in after loading: the switch is
 * only a sound, so neither the fixture nor this helper can tell which mode NVDA is in.
 */
export function inFocusMode<T>(recordKeys: RecordKeys, fn: () => Promise<T>): Promise<T> {
  return toggledMode(recordKeys, fn);
}

/**
 * Runs `fn` in NVDA's browse mode, where quick navigation keys such as `h` work, then switches back,
 * also when `fn` fails. Call it in focus mode: in a dialog, or in a list NVDA switched to focus mode
 * by itself (see `inFocusMode`).
 */
export function inBrowseMode<T>(recordKeys: RecordKeys, fn: () => Promise<T>): Promise<T> {
  return toggledMode(recordKeys, fn);
}

async function toggledMode<T>(recordKeys: RecordKeys, fn: () => Promise<T>): Promise<T> {
  await recordKeys(nvda.toggleMode);
  try {
    return await fn();
  } finally {
    await recordKeys(nvda.toggleMode);
  }
}
