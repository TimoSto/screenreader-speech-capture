import { parseKeyChord } from '@screenreader-speech-capture/shared';
import { errorMessage, FOCUS_TARGETS } from '@screenreader-speech-capture/shared/rules';
import type {
  WalkKeysOptions,
  WalkPressOptions,
} from '../../../../application/ports/in/key-walks.js';
import { CAPTURE_DEFAULTS } from '../../../../domain/capture-defaults.js';
import { KeyWalkError } from '../../../../domain/errors.js';
import { UNTIL_MAX_DEFAULT, type WalkStep } from '../../../../domain/key-walk.js';
import { walkEndTest, type SayPattern } from '../../../../domain/say-pattern.js';
import { EXIT, type Command, type Context, type HelpLine } from '../command.js';
import { optionalDuration } from '../duration-arg.js';
import { describeError } from '../errors.js';
import { TRUNCATED_WARNING } from '../format.js';
import { NAME, UsageError, expectArgs, optionalInt, type Values, choice } from '../options.js';

// A key walk on the VM (docs/usage/client-cli.md#walking-with-a-key).

const WALK: HelpLine = {
  usage: 'walk <key> (--max <n> | --until <text> [--max <n>]) [--regex | --words]',
  description: [
    'Press one chord ("Tab", "h") again and again and print what each said:',
    '--max presses, or until one says --until (case and extra spaces',
    `ignored; --regex or whole --words; --max then defaults to ${UNTIL_MAX_DEFAULT}).`,
    'Exits 1 at a press that says nothing or whose speech goes on, and when',
    '--until is not reached',
  ],
};

const WALK_OPTIONS: HelpLine = {
  usage: 'walk … [--expect <target>] [--no-mark] [--first-within|--quiet-for|--timeout|--settle]',
  description: [
    'As for press: the guard per key, the markers, and the times of each press',
    `(default ${CAPTURE_DEFAULTS.firstWithin}, ${CAPTURE_DEFAULTS.quietFor}, ${CAPTURE_DEFAULTS.timeout} ms)`,
  ],
};

export const walk: Command = {
  options: [
    'max',
    'until',
    'regex',
    'words',
    'expect',
    'no-mark',
    'first-within',
    'quiet-for',
    'timeout',
    'settle',
  ],
  help: [WALK, WALK_OPTIONS],
  async run(args, ctx) {
    const { values, walks, out, io, json } = ctx;
    const [key] = expectArgs(args, 1, WALK.usage);
    const parsed = parseKeyChord(key);
    if (!parsed.ok) throw new UsageError(`Invalid key: ${parsed.message} (key names: --help).`);
    const options = walkOptions(values);
    try {
      const steps = await walks().walkKeys(key, options);
      report(ctx, steps);
      out('walk', { walked: true, steps: steps.map(stepOutput) }, stepLines(steps));
      return EXIT.ok;
    } catch (error) {
      if (!(error instanceof KeyWalkError)) throw error;
      const { failure, press, steps, entries, reason } = error;
      report(ctx, steps);
      // A press that failed ends like a command that failed that way.
      const cause = failure === 'failed' ? describeError(error.cause) : undefined;
      if (json || steps.length > 0) {
        out(
          'walk',
          {
            walked: false,
            failure,
            press,
            message: reason,
            steps: steps.map(stepOutput),
            entries,
            ...(cause === undefined ? {} : { cause: cause.output.error }),
          },
          stepLines(steps),
        );
      }
      io.stderr(`${NAME}: ${reason}.\n`);
      return cause?.exit ?? EXIT.timeout;
    }
  },
};

function walkOptions(values: Values): WalkKeysOptions {
  const max = optionalInt(values, 'max', 1);
  const until = untilOption(values);
  const expectedTarget = choice('expect', values.expect, FOCUS_TARGETS);
  const shared: WalkPressOptions = {
    expectedTarget,
    mark: values['no-mark'] ? false : undefined,
    firstWithin: optionalDuration(values, 'first-within', 0),
    quietFor: optionalDuration(values, 'quiet-for', 1),
    timeout: optionalDuration(values, 'timeout', 0),
    settle: optionalDuration(values, 'settle', 0),
  };
  if (until !== undefined) return { ...shared, until, max };
  // Without a known end, a walk without --max would run into the browser's own controls.
  if (max === undefined) throw new UsageError(`Usage: ${NAME} ${WALK.usage}`);
  return { ...shared, max };
}

/** `--until` as a pattern of `say`, checked before the first press. */
function untilOption({ until, regex, words }: Values): SayPattern | undefined {
  if (until === undefined) {
    if (regex || words) throw new UsageError('--regex and --words go with --until.');
    return undefined;
  }
  if (regex && words) throw new UsageError('Use either --regex or --words.');
  let pattern: SayPattern = until;
  if (words) pattern = { words: until };
  try {
    if (regex) pattern = new RegExp(until, 'u');
    walkEndTest(pattern);
  } catch (error) {
    throw new UsageError(`Invalid --until: ${errorMessage(error)}`);
  }
  return pattern;
}

/** Says on stderr that speech is missing from a step. */
function report({ io }: Context, steps: readonly WalkStep[]): void {
  if (steps.some((step) => step.truncated)) io.stderr(`${NAME}: ${TRUNCATED_WARNING}\n`);
}

/**
 * A step as `--json` prints it, field by field: a step has more (`utterances`), and `out` can't tell
 * (docs/implementation/decisions.md#a-recordings-utterances-are-its-entries-texts-without-extra-whitespace).
 */
const stepOutput = ({ text, entries, truncated, startSeq, window }: WalkStep) => ({
  text,
  entries,
  truncated,
  startSeq,
  ...(window === undefined ? {} : { window }),
});

const stepLines = (steps: readonly WalkStep[]) =>
  steps.map((step, i) => `${i + 1}. ${step.text}`).join('\n');
