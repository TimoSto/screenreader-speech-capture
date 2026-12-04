// The bridge's HTTP API, for what a UI test sets up and checks next to the browser: the requests
// of e2e/support/api.ts and the helpers that need Playwright.
import type { SpeechEntryDto } from '@screenreader-speech-capture/shared';
import { getSpeech } from '../support/api.js';
import type { BridgeProcess } from '../support/bridge-process.js';
import { expect } from './fixtures.js';

export {
  addMarker,
  startSession,
  endSession,
  listSessions,
  clearSpeech,
  getStatus,
  getConfig,
  updateConfig,
} from '../support/api.js';

/** The entries in the buffer, at most the API's default page. */
export async function getEntries(bridge: BridgeProcess): Promise<SpeechEntryDto[]> {
  return (await getSpeech(bridge)).entries;
}

/** Capture is asynchronous: waits until the bridge has recorded `text`. */
export async function waitForSpeech(bridge: BridgeProcess, text: string): Promise<void> {
  await expect
    .poll(async () => (await getEntries(bridge)).map((entry) => entry.text))
    .toContain(text);
}
