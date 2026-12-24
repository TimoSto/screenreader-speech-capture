import { test } from '@playwright/test';
import type {
  ScreenReader,
  ScreenReaderKeys,
} from '@screenreader-speech-capture/client/playwright';
import { expect } from './fixtures.js';

// "selected" when an option becomes the selected one, "not selected" on the others (recorded on the
// VM).
const SELECTED = /(?<!\bnot )\bselected\b/i;

/**
 * What choosing an option said. NVDA says "selected"; JAWS says only the key, so there nothing is
 * asserted (docs/usage/nvda-and-jaws.md). Check in the page that the option is selected.
 */
export function expectChosen(
  chosen: Awaited<ReturnType<ScreenReader['recordKeys']>>,
  keys: ScreenReaderKeys,
  message?: string,
): void {
  if (keys.name === 'nvda') expect(chosen, message).toSay(SELECTED);
  else {
    test.info().annotations.push({
      type: 'not asserted',
      description: `${keys.name}: "selected" after choosing an option`,
    });
  }
}
