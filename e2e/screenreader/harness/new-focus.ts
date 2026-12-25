import { test } from '@playwright/test';
import type {
  ScreenReader,
  ScreenReaderKeys,
  SayPattern,
} from '@screenreader-speech-capture/client/playwright';
import { expect } from './fixtures.js';

/**
 * What has the focus after a question was confirmed. JAWS sometimes names the dialog's button
 * instead, so there nothing is asserted (docs/usage/nvda-and-jaws.md#dialogs). Check in the page
 * where the focus is, and that the message that the action is done was said.
 */
export function expectNewFocus(
  confirmed: Awaited<ReturnType<ScreenReader['recordKeys']>>,
  keys: ScreenReaderKeys,
  focus: SayPattern,
): void {
  if (keys.name === 'nvda') expect(confirmed).toSay(focus);
  else {
    test.info().annotations.push({
      type: 'not asserted',
      description: `${keys.name}: the new focus after confirming a question`,
    });
  }
}
