import type { SpeechCapture } from '../../../application/ports/in/speech-capture.js';
import type { BridgeStatus } from '../../../domain/bridge-status.js';
import { checkPlaywrightVersion } from '../../../domain/playwright-version.js';

/**
 * Before the fixture connects to the bridge's Playwright server: throws `PlaywrightVersionError` if
 * the server would refuse this Playwright (`local`). It only explains a connection that would fail
 * anyway, so it never causes a failure itself: if the status can't be read, the check is skipped
 * (it may be an older bridge the fixture still works with; an unreachable one is reported by the
 * other fixtures).
 */
export async function checkServerVersion(
  speech: Pick<SpeechCapture, 'status'>,
  local: string,
): Promise<void> {
  let status: BridgeStatus;
  try {
    status = await speech.status();
  } catch {
    return;
  }
  // `stopped`: the server is disabled, so its version means nothing; connecting reports that it is
  // disabled.
  if (status.playwright.state === 'stopped') return;
  checkPlaywrightVersion(status.playwright.version, local);
}
