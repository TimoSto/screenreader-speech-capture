// Key walks (docs/usage/client.md#walking-with-a-key): one `recordKeys` per press until `until` or
// `max` (`walkKeys`, `walkTo`), or once per stop the caller wrote, with the stop's key, its speech
// matched against the stop's `say` and `sayNot`, then the stop's own `check` (`expectWalk`,
// docs/usage/client.md#asserting-a-walk).
// `sayAtFocus` asks for the focused element again and again (docs/usage/client.md#asking-for-the-focus).
// Focus is the caller's check in a walk, never asserted here
// (docs/implementation/decisions.md#expectwalk-checks-the-speech-the-caller-checks-the-focus).
import { finiteDuration } from '../../domain/duration.js';
import {
  KeyWalkError,
  SayAtFocusError,
  SpeechTimeoutError,
  type FocusAsk,
  type KeyWalkDetails,
} from '../../domain/errors.js';
import {
  checkFocusTries,
  checkWalkMax,
  FOCUS_PAUSE_DEFAULT,
  FOCUS_TRIES_DEFAULT,
  UNTIL_MAX_DEFAULT,
  type WalkStep,
} from '../../domain/key-walk.js';
import {
  describePattern,
  missingSay,
  saidOf,
  samePattern,
  sayTests,
  unsettledSay,
  walkEndTest,
  type SayPattern,
  type SayTest,
} from '../../domain/say-pattern.js';
import type {
  ExpectWalkOptions,
  KeyWalks,
  SayAtFocusOptions,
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
import type { Clock } from '../ports/out/clock.js';

export interface KeyWalkServiceDeps {
  /** The presses; their options (a key guard, default times) are the caller's. */
  input: Pick<NativeInput, 'recordKeys'>;
  /** The pause between two asks of `sayAtFocus`. */
  clock: Pick<Clock, 'sleep'>;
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
    if (reachedEnd !== undefined)
      throw fail({ failure: 'end-not-reached', truncated: steps.some((step) => step.truncated) });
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
    // No stops, no press: an empty list passes, as Playwright's `toHaveText([])` does
    // (docs/implementation/decisions.md#an-expectwalk-table-holds-other-keys-unwanted-speech-and-no-stops).
    const max = stops.length;
    // Checked before the first press, so a typo in a late stop doesn't cost a walk.
    const tests = stops.map(stopTests);
    const keys = stops.map((stop) => stop.key ?? key);
    // Only a walk of several keys names them in its error.
    const pressKeys = keys.some((pressKey) => pressKey !== key) ? keys : undefined;
    const steps: WalkStep[] = [];

    for (const [i, stop] of stops.entries()) {
      const { label, note } = stop;
      const fail: WalkFail = (details) =>
        new KeyWalkError({
          key,
          max,
          steps: [...steps],
          label,
          note,
          pressKeys: pressKeys?.slice(0, i + 1),
          ...details,
        });
      const step = await this.#pressStep(keys[i]!, options, hooks, fail);
      const { say, sayNot } = tests[i]!;
      const missing = missingSay(say, step.text);
      const unwanted = saidOf(sayNot, step.text);
      const unsettled = unsettledSay(sayNot, step);
      // Run even after a mismatch, so the error tells a wrong announcement from a wrong focus.
      const checkError = await runCheck(stop, step);
      if (
        missing.length > 0 ||
        unwanted.length > 0 ||
        unsettled.length > 0 ||
        checkError !== undefined
      ) {
        throw fail({
          failure: 'mismatch',
          entries: step.entries,
          focused: step.focused,
          missing,
          unwanted,
          unsettled,
          truncated: step.truncated,
          checkError,
          cause: checkError,
        });
      }
      steps.push(step);
    }
    return steps;
  }

  async sayAtFocus(
    key: string,
    say: SayPattern | readonly SayPattern[],
    options: SayAtFocusOptions = {},
    { aroundPress = run }: Pick<WalkHooks, 'aroundPress'> = {},
  ): Promise<InputRecording> {
    const { tries = FOCUS_TRIES_DEFAULT, pause = FOCUS_PAUSE_DEFAULT, ...pressOptions } = options;
    checkFocusTries(tries);
    const pauseMs = finiteDuration('pause', pause);
    const tests = sayTests(say);
    if (tests.length === 0) throw new TypeError('say needs at least one pattern');
    const asks: FocusAsk[] = [];
    let unpaused: SpeechTimeoutError | undefined;

    for (let ask = 1; ask <= tries; ask++) {
      if (ask > 1) await this.#deps.clock.sleep(pauseMs, pressOptions.signal);
      try {
        const said = await aroundPress(key, () => this.#deps.input.recordKeys(key, pressOptions));
        if (missingSay(tests, said.text).length === 0) return said;
        asks.push({ entries: said.entries, timedOut: false });
      } catch (error) {
        // Still talking is what asking again is for; anything else wouldn't get better.
        if (!(error instanceof SpeechTimeoutError)) throw error;
        unpaused = error;
        asks.push({ entries: error.entries, timedOut: true });
      }
    }
    const patterns = tests.map(({ pattern }) => pattern);
    throw new SayAtFocusError(key, patterns, asks, { cause: unpaused });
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
        throw fail({
          failure: 'timeout',
          entries: error.entries,
          focused,
          truncated: error.truncated,
          cause: error,
        });
      }
      // Whether the keys were sent is unknown, so the focus says nothing about this press.
      throw fail({ failure: 'failed', cause: error });
    }
    const { status, ...said } = recording;
    const focused = await readFocused();
    if (status === 'no-speech' || said.text === '') {
      throw fail({ failure: 'silent', entries: said.entries, focused, truncated: said.truncated });
    }
    return focused === undefined ? said : { ...said, focused };
  }
}

const noFocus = () => Promise.resolve(undefined);
const run = (_keys: string, press: () => Promise<InputRecording>) => press();

/**
 * A stop's `say` and `sayNot` as tests. A pattern in both can't be met, so it is rejected; only
 * the same pattern is found, as whether two expressions overlap can't be told.
 */
function stopTests(stop: WalkStop): { say: SayTest[]; sayNot: SayTest[] } {
  const say = sayTests(stop.say);
  const sayNot = sayTests(stop.sayNot, 'sayNot');
  const both = say.find((test) => sayNot.some((not) => samePattern(test.pattern, not.pattern)));
  if (both !== undefined) {
    throw new TypeError(`say and sayNot of a stop both hold ${describePattern(both.pattern)}`);
  }
  return { say, sayNot };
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
