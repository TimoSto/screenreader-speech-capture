// The checks behind the speech matchers `toSay` and `toSayInOrder`
// (docs/usage/client.md#asserting-what-was-said): synchronous, on speech already recorded.
import { TRUNCATED_HINT } from './errors.js';
import { taggedText } from './speech-entry.js';
import { describeFocused, type FocusedElement } from './key-walk.js';
import {
  describePattern,
  isSayPattern,
  sayTests,
  type SayPattern,
  type SayTest,
} from './say-pattern.js';

/**
 * What said something: a recording (`speech.record`, `recordKeys`, `recordClick`) or a walk step.
 * Only `text` is needed; the rest makes a failure message tell more.
 */
export interface SaidText {
  readonly text: string;
  /** Its utterances, for the message: their `seq` and `kind` when they have them. */
  readonly entries?: readonly {
    readonly text: string;
    readonly seq?: number | undefined;
    readonly kind?: string | undefined;
    readonly level?: string | undefined;
  }[];
  /** A recording of an input: `no-speech` when nothing was said within `firstWithin`. */
  readonly status?: string;
  /** Some of its speech is missing: a check that needs all of it then fails. */
  readonly truncated?: boolean | undefined;
  /** A walk step: the focused element after its press. */
  readonly focused?: FocusedElement | undefined;
}

/** One recording or step, or several (a walk), whose texts are checked as one. */
export type Said = SaidText | readonly SaidText[];

/** What made a recording, as far as the fixture knows it, for the message. */
export interface SaidContext {
  /** Such as ``pressed `Tab` `` or ``press 3 of `Tab` ``. */
  readonly action: string;
  /** How long the recording waited for the first speech. */
  readonly firstWithin?: number | undefined;
}

export interface SayCheckOptions {
  /** Inverted by `.not`: the check passes when the speech is not as described. */
  readonly isNot: boolean;
  /** What the fixture remembers about a recording; `undefined`: nothing. */
  readonly contextOf?: ((said: SaidText) => SaidContext | undefined) | undefined;
}

/** The answer of a check, for `expect.extend`: `message` describes the failure. */
export interface SayCheck {
  readonly pass: boolean;
  readonly message: string;
}

/**
 * Whether the speech is as described without `.not`. `unknown`: speech is missing, and what is left
 * doesn't settle it.
 */
type Verdict = 'yes' | 'no' | 'unknown';

/**
 * What the whole speech would say: a text that was heard stays heard, one that wasn't may be in the
 * missing part. A regular expression about absence or a boundary (`^`, `$`, `(?!…)`) can't be told
 * from one about a text, so its match counts too.
 */
function verdictOf(holds: boolean, subject: readonly SaidText[]): Verdict {
  if (holds) return 'yes';
  return isIncomplete(subject) ? 'unknown' : 'no';
}

const isIncomplete = (subject: readonly SaidText[]): boolean =>
  subject.some(({ truncated }) => truncated === true);

/**
 * The check's answer. `expect` fails on `pass === isNot`, so an unknown verdict answers `isNot`:
 * it fails with and without `.not`, and its first line names the gap.
 */
function sayCheck(
  verdict: Verdict,
  name: string,
  subject: readonly SaidText[],
  options: SayCheckOptions,
  head: string,
  detail?: readonly string[],
): SayCheck {
  const unknown = verdict === 'unknown';
  const gist = unknown ? `${head}; ${TRUNCATED_HINT}` : head;
  return {
    pass: unknown ? options.isNot : verdict === 'yes',
    message: message(name, subject, options, gist, detail),
  };
}

/** The most utterances a message lists. */
export const UTTERANCES_IN_MESSAGE = 40;

/**
 * `toSay`: every pattern is said somewhere in the text (all texts joined, so a pattern may span
 * steps); with `.not`, none is. `times`: one pattern, said exactly that often (`.not`: any other
 * count). On truncated speech, a check fails where the missing part could change the answer.
 */
export function checkSay(
  said: unknown,
  say: SayPattern | readonly SayPattern[],
  options: SayCheckOptions & { readonly times?: number | undefined },
): SayCheck {
  const name = matcherName('toSay', options.isNot);
  const subject = saidOf(said, name);
  const tests = patternsOf(say, name);
  const { times } = options;
  const text = joinedText(subject);

  if (times !== undefined) {
    if (!Number.isInteger(times) || times < 0) {
      throw new RangeError(`${name}: times must be an integer of at least 0, got ${times}`);
    }
    if (tests.length !== 1) throw new TypeError(`${name}: times needs exactly one pattern`);
    const test = tests[0]!;
    const count = test.count(text);
    // A missing part can only add to what was said: a count above `times` is settled.
    const verdict =
      count <= times && isIncomplete(subject) ? 'unknown' : count === times ? 'yes' : 'no';
    const expected = options.isNot ? 'another count' : timesText(times);
    const pattern = describePattern(test.pattern);
    const atLeast = verdict === 'unknown' ? 'at least ' : '';
    const head =
      verdict === 'unknown' && count === 0
        ? `can't tell how often it said ${pattern}, expected ${expected}`
        : `${pattern} was said ${atLeast}${timesText(count)}, expected ${expected}`;
    return sayCheck(verdict, name, subject, options, head);
  }

  const heard = tests.filter((test) => test.test(text)).map(({ pattern }) => pattern);
  const missing = tests.filter((test) => !test.test(text)).map(({ pattern }) => pattern);
  if (options.isNot) {
    const verdict = verdictOf(heard.length > 0, subject);
    const head =
      verdict === 'unknown'
        ? `can't tell whether it said ${describeList(missing)}`
        : `said ${describeList(heard)}`;
    const detail =
      tests.length > 1 ? [`Expected none of: ${describeList(tests.map(patternOf))}`] : [];
    return sayCheck(verdict, name, subject, options, head, detail);
  }
  const head =
    text.trim() === '' ? silence(subject, options) : `did not say ${describeList(missing)}`;
  const detail =
    tests.length > 1 || text.trim() === ''
      ? [`Expected: ${describeList(tests.map(patternOf))}`]
      : [];
  return sayCheck(verdictOf(missing.length === 0, subject), name, subject, options, head, detail);
}

/**
 * `toSayInOrder`: the patterns are said one after another (each match starts after the end of the
 * one before); with `.not`, they aren't. Truncated speech as for {@link checkSay}.
 */
export function checkSayInOrder(
  said: unknown,
  say: readonly SayPattern[],
  options: SayCheckOptions,
): SayCheck {
  const name = matcherName('toSayInOrder', options.isNot);
  const subject = saidOf(said, name);
  if (!Array.isArray(say)) throw new TypeError(`${name}: the patterns must be a list`);
  const tests = patternsOf(say, name);
  const text = joinedText(subject);
  const expected = `Expected in order: ${describeList(tests.map(patternOf))}`;

  const failed = firstOutOfOrder(tests, text);
  const verdict = verdictOf(failed === undefined, subject);

  if (options.isNot) {
    const said = verdict === 'unknown' ? "can't tell whether it said" : 'said';
    const head = `${said} ${describeList(tests.map(patternOf))} in this order`;
    return sayCheck(verdict, name, subject, options, head);
  }
  if (failed === undefined) return sayCheck(verdict, name, subject, options, 'passed');
  const head = text.trim() === '' ? silence(subject, options) : orderFailure(tests, failed, text);
  return sayCheck(verdict, name, subject, options, head, [expected]);
}

/** The index of the first pattern not found after the one before it; `undefined`: all were. */
function firstOutOfOrder(tests: readonly SayTest[], text: string): number | undefined {
  let from = 0;
  for (const [i, test] of tests.entries()) {
    const at = test.find(text, from);
    if (at === undefined) return i;
    from = at.end;
  }
  return undefined;
}

function orderFailure(tests: readonly SayTest[], failed: number, text: string): string {
  const pattern = describePattern(tests[failed]!.pattern);
  if (failed === 0) return `did not say ${pattern}`;
  const before = describePattern(tests[failed - 1]!.pattern);
  const elsewhere = tests[failed]!.test(text) ? ' (only before it)' : '';
  return `did not say ${pattern} after ${before}${elsewhere}`;
}

function matcherName(matcher: string, isNot: boolean): string {
  return `expect(said)${isNot ? '.not' : ''}.${matcher}`;
}

/** The subject as a list, checked: a matcher can be handed anything. */
function saidOf(said: unknown, name: string): readonly SaidText[] {
  const list: readonly unknown[] = Array.isArray(said) ? said : [said];
  const isSaid = (value: unknown): value is SaidText =>
    typeof value === 'object' && value !== null && typeof (value as SaidText).text === 'string';
  if (!list.every(isSaid)) {
    throw new TypeError(
      `${name}: expected a recording, a walk step or a list of them (with a text), got ${describeValue(said)}`,
    );
  }
  return list;
}

function patternsOf(say: unknown, name: string): SayTest[] {
  const list: readonly unknown[] = isSayPattern(say) ? [say] : Array.isArray(say) ? say : [say];
  if (list.length === 0) throw new TypeError(`${name}: expected at least one pattern`);
  if (!list.every(isSayPattern)) {
    throw new TypeError(
      `${name}: a pattern is a string, a regular expression or { words }, got ${describeValue(say)}`,
    );
  }
  try {
    return sayTests(list);
  } catch (error) {
    throw new TypeError(`${name}: a pattern must not be an empty string or hold no words`, {
      cause: error,
    });
  }
}

const patternOf = ({ pattern }: SayTest): SayPattern => pattern;

function joinedText(subject: readonly SaidText[]): string {
  return subject.map(({ text }) => text).join(' ');
}

function describeList(patterns: readonly SayPattern[]): string {
  return patterns.map(describePattern).join(', ');
}

function describeValue(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return 'a list';
  return value === null ? 'null' : typeof value;
}

function timesText(count: number): string {
  return count === 1 ? 'once' : `${count} times`;
}

/** The first line's story when nothing was said. */
function silence(subject: readonly SaidText[], options: SayCheckOptions): string {
  if (subject.length !== 1) return `the ${subject.length} steps said nothing`;
  const context = options.contextOf?.(subject[0]!);
  const within = context?.firstWithin === undefined ? '' : ` within ${context.firstWithin} ms`;
  return `${context?.action ?? 'the recording'} said nothing${within}`;
}

/**
 * The message: the gist on the first line (it heads the failed test's marker), then the details
 * and what was said, utterance by utterance.
 */
function message(
  name: string,
  subject: readonly SaidText[],
  options: SayCheckOptions,
  head: string,
  detail: readonly string[] = [],
): string {
  const lines = [`${name}: ${head}`, ...detail];
  if (subject.length === 1) {
    lines.push(...describeOne(subject[0]!, options));
  } else {
    lines.push(`Said in ${subject.length} steps:`);
    let shown = 0;
    for (const [i, step] of subject.entries()) {
      const action = options.contextOf?.(step)?.action;
      lines.push(`  ${i + 1}${action === undefined ? '' : ` ${action}`}${aboutStep(step)}`);
      const utterances = utterancesOf(step);
      const room = Math.max(UTTERANCES_IN_MESSAGE - shown, 0);
      lines.push(...utterances.slice(0, room).map((line) => `    ${line}`));
      if (utterances.length > room) lines.push(`    … ${utterances.length - room} more`);
      shown += utterances.length;
    }
  }
  return lines.join('\n');
}

function describeOne(said: SaidText, options: SayCheckOptions): string[] {
  const action = options.contextOf?.(said)?.action;
  const utterances = utterancesOf(said);
  const shown = utterances.slice(0, UTTERANCES_IN_MESSAGE).map((line) => `  ${line}`);
  if (utterances.length > UTTERANCES_IN_MESSAGE) {
    shown.push(`  … ${utterances.length - UTTERANCES_IN_MESSAGE} more`);
  }
  return [`Said${action === undefined ? '' : ` after ${action}`}${aboutStep(said)}:`, ...shown];
}

/** ` (status: silent, incomplete, focus: button "Save")`, or nothing. */
function aboutStep({ status, truncated, focused }: SaidText): string {
  const about = [
    ...(status === undefined ? [] : [`status: ${status}`]),
    ...(truncated === true ? ['incomplete'] : []),
    ...(focused === undefined ? [] : [`focus: ${describeFocused(focused)}`]),
  ];
  return about.length === 0 ? '' : ` (${about.join(', ')})`;
}

/** One line per utterance: `#12 Save, button`; the text when there are no entries. */
function utterancesOf({ text, entries }: SaidText): string[] {
  if (entries === undefined) return text === '' ? ['(nothing)'] : [JSON.stringify(text)];
  if (entries.length === 0) return ['(nothing)'];
  return entries.map((entry) =>
    [...(entry.seq === undefined ? [] : [`#${entry.seq}`]), taggedText(entry)].join(' '),
  );
}
