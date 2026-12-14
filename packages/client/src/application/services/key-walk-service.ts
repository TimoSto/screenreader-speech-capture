// Key walks (docs/usage/client.md#walking-with-a-key): one `recordKeys` per press until `until` or
// `max` (`walkKeys`, `walkTo`), or once per stop the caller wrote, its speech matched against the
// stop's `say`, then the stop's own `check` (`expectWalk`, docs/usage/client.md#asserting-a-walk).
// Focus is the caller's check, never asserted here
// (docs/implementation/decisions.md#expectwalk-checks-the-speech-the-caller-checks-the-focus).
import { KeyWalkError, SpeechTimeoutError, type KeyWalkDetails } from '../../domain/errors.js';
import { checkWalkMax, UNTIL_MAX_DEFAULT, type WalkStep } from '../../domain/key-walk.js';
import { missingSay, sayTests, walkEndTest, type SayPattern } from '../../domain/say-pattern.js';
import type {
  ExpectWalkOptions,
  KeyWalks,
  WalkHooks,
  WalkKeysOptions,
  WalkStop,
  WalkToOptions,
  WalkToStep,
} from '../ports/in/key-walks.js';
import type {
  InputRecording,
  InputRecordOptions,
  NativeInput,
  PressKeysOptions,
} from '../ports/in/native-input.js';

export interface KeyWalkServiceDeps {
  /** The presses; their options (a key guard, default times) are the caller's. */
  input: Pick<NativeInput, 'recordKeys'>;
}

/** Builds the {@link KeyWalkError} of a walk from what its press knows; the walk adds the rest. */
type WalkFail = (details: Omit<KeyWalkDetails, 'key' | 'max' | 'steps' | 'until'>) => KeyWalkError;

export class KeyWalkService implements KeyWalks {
  readonly #deps: KeyWalkServiceDeps;

  constructor(deps: KeyWalkServiceDeps) {
    this.#deps = deps;
  }

  async walkKeys(
    key: string,
    options: WalkKeysOptions,
    hooks: WalkHooks = {},
  ): Promise<WalkStep[]> {
    const { max: maxOption, until, ...pressOptions } = options;
    const max = maxOption ?? UNTIL_MAX_DEFAULT;
    checkWalkMax(max);
    const reachedEnd = until === undefined ? undefined : walkEndTest(until);
    const steps: WalkStep[] = [];
    const fail: WalkFail = (details) =>
      new KeyWalkError({ key, max, steps: [...steps], until, ...details });

    for (let press = 1; press <= max; press++) {
      const step = await this.#pressStep(key, pressOptions, hooks, fail);
      steps.push(step);
      if (reachedEnd?.(step.text) === true) return steps;
    }
    if (reachedEnd !== undefined) throw fail({ failure: 'end-not-reached' });
    return steps;
  }

  async walkTo(
    key: string,
    until: SayPattern,
    options: WalkToOptions = {},
    hooks?: WalkHooks,
  ): Promise<WalkToStep> {
    const steps = await this.walkKeys(key, { ...options, until }, hooks);
    return { ...steps.at(-1)!, steps };
  }

  async expectWalk(
    key: string,
    stops: readonly WalkStop[],
    options: ExpectWalkOptions = {},
    hooks: WalkHooks = {},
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
      const step = await this.#pressStep(key, options, hooks, fail);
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

  /**
   * One press of a walk: `recordKeys(key)` and the focus after it. A press that says nothing, whose
   * speech doesn't pause or that fails throws `fail(…)`; an abort rejects with the signal's reason.
   */
  async #pressStep(
    key: string,
    pressOptions: PressKeysOptions & InputRecordOptions,
    { readFocused = noFocus, aroundPress = run }: WalkHooks,
    fail: WalkFail,
  ): Promise<WalkStep> {
    let recording: InputRecording;
    try {
      recording = await aroundPress(key, () => this.#deps.input.recordKeys(key, pressOptions));
    } catch (error) {
      if (pressOptions.signal?.aborted === true) throw error;
      if (error instanceof SpeechTimeoutError) {
        const focused = await readFocused();
        throw fail({ failure: 'timeout', entries: error.entries, focused, cause: error });
      }
      // Whether the keys were sent is unknown, so the focus says nothing about this press.
      throw fail({ failure: 'failed', cause: error });
    }
    const { status, ...said } = recording;
    const focused = await readFocused();
    if (status === 'no-speech' || said.text === '') {
      throw fail({ failure: 'silent', entries: said.entries, focused });
    }
    return focused === undefined ? said : { ...said, focused };
  }
}

const noFocus = () => Promise.resolve(undefined);
const run = (_keys: string, press: () => Promise<InputRecording>) => press();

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
