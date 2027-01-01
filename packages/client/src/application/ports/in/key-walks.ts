// Walking with a key (docs/usage/client.md#walking-with-a-key): one `recordKeys` per press. Not
// part of the library's API: main.ts hands it to the Playwright fixture and the CLI's `walk`.
import type { FocusedElement, WalkStep } from '../../../domain/key-walk.js';
import type { SayPattern } from '../../../domain/say-pattern.js';
import type { InputRecording, InputRecordOptions, PressKeysOptions } from './native-input.js';

/** What each press of a walk passes on to `recordKeys`. */
export interface WalkPressOptions extends PressKeysOptions, InputRecordOptions {}

/**
 * The options of `walkKeys`: `max` presses, or until a press says `until` (then `max` is optional,
 * default `UNTIL_MAX_DEFAULT`).
 */
export type WalkKeysOptions = WalkPressOptions & (WalkCount | WalkUntil);

/** A walk of a fixed number of presses. */
export interface WalkCount {
  /**
   * The presses, an integer of at least 1, so a walk can't run into the browser's own controls.
   * The walk returns after this many.
   */
  max: number;
  until?: undefined;
}

/** A walk to a known end. */
export interface WalkUntil {
  /**
   * The known end: the walk returns after the first press whose whole text (its utterances joined
   * with a space) matches. A substring, a regular expression or whole words (`{ words: 'Save' }`),
   * by the rules of `say`: case and extra whitespace ignored.
   */
  until: SayPattern;
  /**
   * The most presses, an integer of at least 1; they end the walk with `KeyWalkError`. Default
   * `UNTIL_MAX_DEFAULT`.
   */
  max?: number | undefined;
}

/** The options of `walkTo`: those of a walk with `until`, which is its own argument. */
export interface WalkToOptions extends WalkPressOptions {
  /** The most presses, as in `walkKeys` with `until`. */
  max?: number | undefined;
}

/** What `walkTo` returns: the press that said `until`, and every press of the walk. */
export type WalkToStep = WalkStep & {
  /** Every press of the walk, the last one included. */
  steps: WalkStep[];
};

/**
 * One stop of `expectWalk`: its press, what it has to say and must not say, and the caller's own
 * check after it (docs/usage/client.md#asserting-a-walk).
 */
export interface WalkStop {
  /** The chord this stop presses, such as `Enter` in a walk with `Tab`. Default: the walk's key. */
  key?: string | undefined;
  /**
   * What the press has to say: every pattern has to match its whole text, in any order, with case
   * and extra whitespace ignored. `null` or missing: the speech is not asserted.
   */
  say?: SayPattern | readonly SayPattern[] | null | undefined;
  /**
   * What the press must not say: no pattern may match its whole text, by the rules of `say`. A
   * pattern that is also in `say` is rejected before the first press. Fails on a `truncated` step,
   * as the missing speech may say it.
   */
  sayNot?: SayPattern | readonly SayPattern[] | undefined;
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

/** The options of `sayAtFocus`: those of each press, and how often it asks. */
export interface SayAtFocusOptions extends WalkPressOptions {
  /** The most asks, an integer of at least 1. Default 3. */
  tries?: number | undefined;
  /**
   * The pause between two asks in milliseconds, so one answer doesn't run into the next recording.
   * Default 500.
   */
  pause?: number | undefined;
}

/** What a walk asks of its caller, the parts that depend on how it runs. */
export interface WalkHooks {
  /**
   * The focused element after a press, for the steps and the errors; must never reject. Missing:
   * no focus is read.
   */
  readFocused?: (() => Promise<FocusedElement | undefined>) | undefined;
  /** Runs each press, for example inside a report's step. Missing: the press just runs. */
  aroundPress?:
    ((keys: string, press: () => Promise<InputRecording>) => Promise<InputRecording>) | undefined;
}

/**
 * Key walks: one `recordKeys` per press. A press that says nothing, whose speech doesn't pause or
 * that fails ends a walk with `KeyWalkError`, which holds the steps before it; an abort rejects
 * with the signal's reason.
 */
export interface KeyWalks {
  /**
   * Presses `key` once per step, `max` times or until a step says `until`, and returns what each
   * press said. Asserts nothing. `max` presses without `until` reject with `KeyWalkError`.
   */
  walkKeys(key: string, options: WalkKeysOptions, hooks?: WalkHooks): Promise<WalkStep[]>;
  /**
   * Presses `key` until a press says `until` and returns that press, with every press of the walk
   * in `steps`. Fails like `walkKeys` with `until`.
   */
  walkTo(
    key: string,
    until: SayPattern,
    options?: WalkToOptions,
    hooks?: WalkHooks,
  ): Promise<WalkToStep>;
  /**
   * Presses `key` (or the stop's own `key`) once per stop and checks each press against its stop:
   * every `say` pattern has to match what it said, no `sayNot` pattern may, and its `check` has to
   * pass. Returns the steps; no stops, no press. The first stop not met ends the walk with a
   * `KeyWalkError` (`mismatch`).
   */
  expectWalk(
    key: string,
    stops: readonly WalkStop[],
    options?: ExpectWalkOptions,
    hooks?: WalkHooks,
  ): Promise<WalkStep[]>;
  /**
   * Presses `key`, the screen reader's command that reads the focus, until one press says every
   * pattern of `say`, and returns that recording. A press that says nothing or whose speech doesn't
   * pause is asked again; any other failure rejects at once. After `tries` presses it rejects with
   * `SayAtFocusError`. Only for a key that changes nothing on the page.
   */
  sayAtFocus(
    key: string,
    say: SayPattern | readonly SayPattern[],
    options?: SayAtFocusOptions,
    hooks?: Pick<WalkHooks, 'aroundPress'>,
  ): Promise<InputRecording>;
}
