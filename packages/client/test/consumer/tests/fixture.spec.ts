import type {
  InputAvailability,
  OutputFormat,
  SpeechWaits,
} from '@screenreader-speech-capture/client';
import { expect, test, type AttachMode } from '@screenreader-speech-capture/client/playwright';

// Types a project may want to name.
export const named: [InputAvailability?, OutputFormat?, AttachMode?, SpeechWaits?] = [];

// Every fixture and option, so a type that a Playwright version lacks shows here.
test.use({ speechCaptureFocus: false });

test('uses the fixtures', async ({ page, speech, setFocus, recordKeys, recordClick }) => {
  await setFocus();
  await page.goto('about:blank');
  await speech.waitForOutput('Submit');
  const keys = await recordKeys('h', { quietFor: 500 });
  const click = await recordClick({ x: 1, y: 1 });
  expect([...keys.entries, ...click.entries]).toBeDefined();
});

test('uses the input fixtures', async ({ click, pressKeys }) => {
  await click({ x: 1, y: 1 });
  await pressKeys(['h', 'h'], { delayMs: 10 });
});
