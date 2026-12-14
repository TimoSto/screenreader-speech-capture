import type { PressKeysOptions } from '../../../application/ports/in/native-input.js';
import type { SpeechCapture } from '../../../application/ports/in/speech-capture.js';

/**
 * The options of the fixture's `pressKeys` and `recordKeys`
 * (docs/usage/client.md#playwright-fixture): unless a call says otherwise, the keys require a
 * browser of the bridge's Playwright server in front. Not with `enabled: false`, and not where the
 * bridge can't check; whether it can is asked on the first call that depends on it, and again until
 * an answer arrives. The call's `signal` also cancels that question.
 */
export function keyGuard(speech: Pick<SpeechCapture, 'status'>, enabled: boolean) {
  // The answer, not the request: a failed or cancelled one is asked again.
  let supported: boolean | undefined;
  return async <O extends PressKeysOptions = PressKeysOptions>(options?: O): Promise<O> => {
    // No options: none of the caller's to keep, so an empty object is all of them.
    const given = options ?? ({} as O);
    if (!enabled || given.expectedTarget !== undefined) return given;
    supported ??= (await speech.status({ signal: given.signal })).input.guardKeys;
    return supported ? { ...given, expectedTarget: 'playwright' } : given;
  };
}
