// The speech matchers `toSay` and `toSayInOrder` (docs/usage/client.md#asserting-what-was-said),
// for `expect.extend`. Synchronous on a finished recording: they never press or wait again.
import type { ExpectMatcherState, MatcherReturnType } from '@playwright/test';
import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import {
  checkSay,
  checkSayInOrder,
  type Said,
  type SaidContext,
  type SaidText,
  type SayCheck,
} from '../../../domain/said.js';
import type { SayPattern } from '../../../domain/say-pattern.js';

/**
 * What the fixture knows about the recordings it returned, for the matchers' messages. Weak, so a
 * recording is forgotten with the test that held it.
 */
const contexts = new WeakMap<object, SaidContext>();

/** Remembers how `said` was recorded: the action and how long it waited for speech. */
export function rememberSaid(said: object, action: string, firstWithin?: number): void {
  contexts.set(said, {
    action,
    firstWithin: firstWithin ?? API_LIMITS.capture.firstWithinMs.default,
  });
}

/** `` `Tab` `` or `` `h`, `h` ``, for a message. */
export function describeKeys(keys: string | readonly string[]): string {
  return (typeof keys === 'string' ? [keys] : keys).map((key) => `\`${key}\``).join(', ');
}

const contextOf = (said: SaidText): SaidContext | undefined => contexts.get(said);

function result(matcher: string, check: SayCheck): MatcherReturnType {
  return { pass: check.pass, message: () => check.message, name: matcher };
}

export interface SayOptions {
  /** Exactly this often (one pattern only); with `.not`, any other count. */
  times?: number | undefined;
}

/** The matchers, for `expect.extend`. */
export const speechMatchers = {
  /**
   * Every pattern is said (all texts of a list joined, so one may span steps); with `.not`, none
   * of them is. `times`: one pattern, said exactly that often.
   */
  toSay(
    this: ExpectMatcherState,
    said: Said,
    say: SayPattern | readonly SayPattern[],
    options: SayOptions = {},
  ): MatcherReturnType {
    return result(
      'toSay',
      checkSay(said, say, { isNot: this.isNot, contextOf, times: options.times }),
    );
  },
  /** The patterns are said one after another; with `.not`, they aren't. */
  toSayInOrder(
    this: ExpectMatcherState,
    said: Said,
    say: readonly SayPattern[],
  ): MatcherReturnType {
    return result('toSayInOrder', checkSayInOrder(said, say, { isNot: this.isNot, contextOf }));
  },
};
