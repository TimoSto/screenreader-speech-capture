import type { PressKeysOptions } from '../../../application/ports/in/native-input.js';
import type { SpeechCapture } from '../../../application/ports/in/speech-capture.js';
import { canGuardKeys } from '../../../domain/api-features.js';

/**
 * The options of the fixture's `pressKeys` and `recordKeys`
 * (docs/usage/client.md#playwright-fixture): unless a call says otherwise, the keys require a
 * browser of the bridge's Playwright server in front. Not with `enabled: false`, and not where
 * the bridge can't check, which is asked on the first call that depends on it, until it answers.
 * The call's `signal` gives up that question too.
 */
export function keyGuard(speech: Pick<SpeechCapture, 'status'>, enabled: boolean) {
  // The answer, not the request: a failed or cancelled one is asked again.
  let supported: boolean | undefined;
  return async <O extends PressKeysOptions>(options?: O): Promise<O | PressKeysOptions> => {
    if (!enabled || options?.expectedTarget !== undefined) return options ?? {};
    supported ??= canGuardKeys(await speech.status({ signal: options?.signal }));
    return supported ? { ...options, expectedTarget: 'playwright' } : (options ?? {});
  };
}
