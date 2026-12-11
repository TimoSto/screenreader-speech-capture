// The `expectWalk` fixture (docs/usage/client.md#asserting-a-walk): one `recordKeys` per stop the
// caller wrote, its speech matched against the stop's `say`, then the stop's own `check`. Focus is
// the caller's check, never read from the page here
// (docs/implementation/decisions.md#expectwalk-checks-the-speech-the-caller-checks-the-focus).
import type {
  InputRecordOptions,
  PressKeysOptions,
} from '../../../application/ports/in/native-input.js';
import { KeyWalkError } from '../../../domain/errors.js';
import { checkWalkMax, type WalkStep } from '../../../domain/key-walk.js';
import { missingSay, sayTests, type SayPattern } from '../../../domain/say-pattern.js';
import { pressStep, type WalkDeps, type WalkFail } from './walk-keys.js';

/**
 * One stop of `expectWalk`: what its press has to say, and the caller's own check after it
 * (docs/usage/client.md#asserting-a-walk).
 */
export interface WalkStop {
  /**
   * What the press has to say: every pattern has to match its whole text, in any order, with case
   * and extra whitespace ignored. `null`: the speech is not asserted.
   */
  say: SayPattern | readonly SayPattern[] | null;
  /**
   * Runs after the press, with its step, such as `() => expect(button).toBeFocused()`; throwing or
   * rejecting fails the stop. Runs also when the speech didn't match, so the error tells both apart.
   */
  check?: ((step: WalkStep) => unknown) | undefined;
  /** Names the stop in the error. Default: none, the press number only. */
  label?: string | undefined;
  /** Added to the error of this stop only: what explains a failure but isn't checked. */
  note?: string | undefined;
}

/** The options of each press of `expectWalk`; it presses once per stop. */
export type ExpectWalkOptions = PressKeysOptions & InputRecordOptions;

/**
 * Presses `key` once per stop and checks each press against its stop: every `say` pattern has to
 * match what it said, then its `check` has to pass. Returns the steps. The first stop not met ends
 * the walk with a `KeyWalkError` (`mismatch`), as does a press that says nothing, whose speech
 * doesn't pause or that fails; an abort rejects with the signal's reason.
 */
export async function expectWalk(
  deps: WalkDeps,
  key: string,
  stops: readonly WalkStop[],
  options: ExpectWalkOptions = {},
): Promise<WalkStep[]> {
  const max = stops.length;
  checkWalkMax(max);
  // Checked before the first press, so a typo in a late stop doesn't cost a walk.
  const tests = stops.map((stop) => sayTests(stop.say));
  const steps: WalkStep[] = [];

  for (const [i, stop] of stops.entries()) {
    const { label, note } = stop;
    const fail: WalkFail = (details) =>
      new KeyWalkError({ key, max, steps: [...steps], label, note, ...details });
    const step = await pressStep(deps, key, options, fail);
    const missing = missingSay(tests[i]!, step.text);
    // Run even after a mismatch, so the error tells a wrong announcement from a wrong focus.
    const checkError = await runCheck(stop, step);
    if (missing.length > 0 || checkError !== undefined) {
      throw fail({
        failure: 'mismatch',
        entries: step.entries,
        focused: step.focused,
        missing,
        checkError,
        cause: checkError,
      });
    }
    steps.push(step);
  }
  return steps;
}

/** What the stop's `check` threw; `undefined`: it passed, or there is none. */
async function runCheck(stop: WalkStop, step: WalkStep): Promise<unknown> {
  if (stop.check === undefined) return undefined;
  try {
    await stop.check(step);
    return undefined;
  } catch (error) {
    return error ?? new Error(`check threw ${String(error)}`);
  }
}
