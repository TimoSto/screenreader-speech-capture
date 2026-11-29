import {
  API_PREFIX,
  checkDto,
  SpeechListSchema,
  type SpeechListDto,
} from '@screenreader-speech-capture/shared';
import { expect, onTestFinished, vi } from 'vitest';
import { startBridge, type BridgeOptions, type BridgeProcess } from '../support/bridge-process.js';

/** A bridge that is stopped after the test. */
export async function startTestBridge(options?: BridgeOptions): Promise<BridgeProcess> {
  const bridge = await startBridge(options);
  onTestFinished(() => bridge.stop());
  return bridge;
}

/** `GET /speech`, with an answer that matches the contract. `query` is without the `?`. */
export async function getSpeech(bridge: BridgeProcess, query = ''): Promise<SpeechListDto> {
  const response = await fetch(`${bridge.url}${API_PREFIX}/speech?${query}`);
  expect(response.status).toBe(200);
  const checked = checkDto(SpeechListSchema, await response.json());
  if (!checked.ok) throw new Error(`${checked.field}: ${checked.message}`);
  return checked.value;
}

/**
 * Capture is asynchronous: reads until `text` is there and returns that page. Wait for the last
 * line a connection sent, then the lines before it are recorded too.
 */
export function waitForSpeech(bridge: BridgeProcess, text: string): Promise<SpeechListDto> {
  return vi.waitFor(
    async () => {
      const page = await getSpeech(bridge);
      expect(page.entries.map((entry) => entry.text)).toContain(text);
      return page;
    },
    { timeout: 5_000 },
  );
}
