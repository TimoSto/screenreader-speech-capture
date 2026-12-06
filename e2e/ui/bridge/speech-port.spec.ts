import { speak } from '../../support/voice.js';
import { getEntries, waitForSpeech } from '../api.js';
import { expect, open, test } from '../fixtures.js';

test('a page in the browser cannot put text into the speech log through the speech port', async ({
  page,
  bridge,
}) => {
  await open(page);

  // The browser sends an HTTP request to the speech port: the bridge must close it unrecorded.
  const outcome = await page.evaluate(async (port) => {
    try {
      await fetch(`http://127.0.0.1:${port}/`, {
        method: 'POST',
        body: 'injected',
        mode: 'no-cors',
      });
      return 'answered';
    } catch {
      return 'failed';
    }
  }, bridge.tcpPort);
  expect(outcome).toBe('failed');

  // A real voice is still recorded, and it is the only entry: the page's request left nothing.
  await speak(bridge.tcpPort, ['spoken by the voice']);
  await waitForSpeech(bridge, 'spoken by the voice');
  expect((await getEntries(bridge)).map((entry) => entry.text)).toEqual(['spoken by the voice']);
});
