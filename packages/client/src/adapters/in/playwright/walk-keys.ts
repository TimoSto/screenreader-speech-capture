// The `walkKeys` fixture (docs/usage/client.md#walking-with-a-key): one `recordKeys` per press until
// `until` or `max`. It asserts nothing: the caller writes the expected stops.
import type {
  InputRecording,
  InputRecordOptions,
  PressKeysOptions,
} from '../../../application/ports/in/native-input.js';
import { KeyWalkError, SpeechTimeoutError, type KeyWalkDetails } from '../../../domain/errors.js';
import { checkWalkMax, type FocusedElement, type WalkStep } from '../../../domain/key-walk.js';
import { walkEndTest, type SayPattern } from '../../../domain/say-pattern.js';

export interface WalkKeysOptions extends PressKeysOptions, InputRecordOptions {
  /**
   * The most presses, an integer of at least 1, so a walk can't run into the browser's own
   * controls. Without `until` the walk returns after this many presses; with it, they end it
   * with `KeyWalkError`.
   */
  max: number;
  /**
   * The known end: the walk returns after the first press whose whole text (its utterances joined
   * with a space) matches. A substring or a regular expression, case-sensitive, or whole words
   * (`{ words: 'Save' }`), case ignored.
   */
  until?: SayPattern | undefined;
}

/** What a walk needs: the fixture's `recordKeys`, with its key guard, and the page's focus. */
export interface WalkDeps {
  recordKeys(keys: string, options: PressKeysOptions & InputRecordOptions): Promise<InputRecording>;
  /** The focused element after a press; never rejects. */
  readFocused(): Promise<FocusedElement | undefined>;
}

/**
 * Presses `key` once per step, up to `max` times or until a step says `until`, and returns what
 * each press said. A press that says nothing, whose speech doesn't pause or that fails ends the
 * walk with {@link KeyWalkError}, which holds the steps before it; an abort rejects with the
 * signal's reason.
 */
export async function walkKeys(
  deps: WalkDeps,
  key: string,
  options: WalkKeysOptions,
): Promise<WalkStep[]> {
  const { max, until, ...pressOptions } = options;
  checkWalkMax(max);
  const reachedEnd = until === undefined ? undefined : walkEndTest(until);
  const steps: WalkStep[] = [];
  const fail: WalkFail = (details) =>
    new KeyWalkError({ key, max, steps: [...steps], until, ...details });

  for (let press = 1; press <= max; press++) {
    const step = await pressStep(deps, key, pressOptions, fail);
    steps.push(step);
    if (reachedEnd?.(step.text) === true) return steps;
  }
  if (reachedEnd !== undefined) throw fail({ failure: 'end-not-reached' });
  return steps;
}

/** Builds the {@link KeyWalkError} of a walk from what its press knows; the walk adds the rest. */
export type WalkFail = (
  details: Omit<KeyWalkDetails, 'key' | 'max' | 'steps' | 'until'>,
) => KeyWalkError;

/**
 * One press of a walk: `recordKeys(key)` and the focus after it. A press that says nothing, whose
 * speech doesn't pause or that fails throws `fail(…)`; an abort rejects with the signal's reason.
 */
export async function pressStep(
  deps: WalkDeps,
  key: string,
  pressOptions: PressKeysOptions & InputRecordOptions,
  fail: WalkFail,
): Promise<WalkStep> {
  let recording: InputRecording;
  try {
    recording = await deps.recordKeys(key, pressOptions);
  } catch (error) {
    if (pressOptions.signal?.aborted === true) throw error;
    if (error instanceof SpeechTimeoutError) {
      const focused = await deps.readFocused();
      throw fail({ failure: 'timeout', entries: error.entries, focused, cause: error });
    }
    // Whether the keys were sent is unknown, so the focus says nothing about this press.
    throw fail({ failure: 'failed', cause: error });
  }
  const { status, ...said } = recording;
  const focused = await deps.readFocused();
  if (status === 'no-speech' || said.text === '') {
    throw fail({ failure: 'silent', entries: said.entries, focused });
  }
  return focused === undefined ? said : { ...said, focused };
}
