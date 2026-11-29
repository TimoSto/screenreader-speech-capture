import { API_PREFIX, checkDto, SpeechListSchema } from '@screenreader-speech-capture/shared';
import { expect, it, onTestFinished } from 'vitest';
import { startBridge } from '../support/bridge-process.js';
import { speak } from '../support/voice.js';

it('GET /speech returns what the voice spoke', async () => {
  const bridge = await startBridge();
  onTestFinished(() => bridge.stop());

  // The umlaut checks that the default code page is decoded.
  await speak(bridge.tcpPort, ['Submit, button', 'Eingabefeld, Straße, leer'], { voice: 'e2e' });

  // Capture is asynchronous, so read until both lines are there.
  await expect
    .poll(async () => {
      const response = await fetch(`${bridge.url}${API_PREFIX}/speech`);
      expect(response.status).toBe(200);
      const checked = checkDto(SpeechListSchema, await response.json());
      if (!checked.ok) throw new Error(`${checked.field}: ${checked.message}`);
      return checked.value;
    })
    .toMatchObject({
      entries: [
        { text: 'Submit, button', voice: 'e2e' },
        { text: 'Eingabefeld, Straße, leer', voice: 'e2e' },
      ],
      truncated: false,
      hasMore: false,
    });
});
