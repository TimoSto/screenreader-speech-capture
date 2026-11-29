import type { PressKeysOptions } from '../../../application/ports/in/native-input.js';
import type { SpeechCapture } from '../../../application/ports/in/speech-capture.js';
import { isOlderApi } from '../../../domain/api-version.js';
import type { BridgeStatus } from '../../../domain/bridge-status.js';

/** Whether the bridge can check which window is in front: API 1.32, and it can read windows. */
function canCheck({ bridge, input }: BridgeStatus): boolean {
  return !isOlderApi(bridge.apiVersion, '1.32') && input.focus.available;
}

/**
 * The options of the fixture's `pressKeys` and `recordKeys`
 * (docs/usage/client.md#playwright-fixture): unless a call says otherwise, the keys require a
 * browser of the bridge's Playwright server in front. Not with `enabled: false`, and not where
 * the bridge can't check, which is asked once, on the first call that depends on it.
 */
export function keyGuard(speech: Pick<SpeechCapture, 'status'>, enabled: boolean) {
  let supported: Promise<boolean> | undefined;
  return async <O extends PressKeysOptions>(options?: O): Promise<O | PressKeysOptions> => {
    if (!enabled || options?.expectedTarget !== undefined) return options ?? {};
    supported ??= speech.status().then(canCheck);
    return (await supported) ? { ...options, expectedTarget: 'playwright' } : (options ?? {});
  };
}
