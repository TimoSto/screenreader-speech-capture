import { parseKeyChord } from '@screenreader-speech-capture/shared';
import {
  READ_GEOMETRY_SCRIPT,
  type InputResult,
  type ScreenPoint,
} from '../../../../domain/native-input.js';
import { CAPTURE_DEFAULTS } from '../../../../domain/capture-defaults.js';
import { FocusError, SpeechTimeoutError } from '../../../../domain/errors.js';
import type {
  InputRecording,
  InputRecordOptions,
} from '../../../../application/ports/in/native-input.js';
import type { SpeechEntry } from '../../../../domain/speech-entry.js';
import { EXIT, type Command, type Context, type HelpLine } from '../command.js';
import { TRUNCATED_WARNING, formatFrontWindow } from '../format.js';
import { optionalDuration } from '../duration-arg.js';
import { NAME, UsageError, expectArgs, requiredSignedInt, choice } from '../options.js';
import { MOUSE_BUTTONS, FOCUS_TARGETS } from '@screenreader-speech-capture/shared/rules';

// Native input on the VM (docs/usage/native-input.md).

// The timing options take times (`<time>` doesn't fit the 100 columns of `click`'s line).
const CAPTURE_USAGE = '[--capture [--first-within|--quiet-for|--timeout|--settle]]';
const CAPTURE_HELP = [
  '--capture prints the speech it caused, timed on the bridge: waits up to',
  '--first-within for the first speech, then until nothing was spoken',
  `for --quiet-for (default ${CAPTURE_DEFAULTS.firstWithin}, ${CAPTURE_DEFAULTS.quietFor}, ${CAPTURE_DEFAULTS.timeout} ms); exits 1 if speech goes`,
  'on until --timeout; --settle <time> first waits for that much silence.',
  'With --json, startSeq is the --since for speech that comes later',
];
const CAPTURE_OPTIONS = ['capture', 'first-within', 'quiet-for', 'timeout', 'settle'] as const;

const WINDOW_HELP = 'names the window that was in front (Windows);';

const NO_MARK_HELP = [
  '--no-mark keeps the bridge from putting a marker (click: …, keys: …)',
  'into the speech log (API 1.34)',
];

const CLICK: HelpLine = {
  usage: `click --x <px> --y <px> [--button <b>] ${CAPTURE_USAGE}`,
  description: [
    'Native click at a screen point in physical pixels, for example to give',
    'a window the focus (negative values: --x=-5); --button left (default),',
    'right or middle;',
    WINDOW_HELP,
    ...CAPTURE_HELP,
  ],
};

const CLICK_NO_MARK: HelpLine = { usage: 'click … --no-mark', description: NO_MARK_HELP };

export const click: Command = {
  options: ['x', 'y', 'button', 'no-mark', ...CAPTURE_OPTIONS],
  help: [CLICK, CLICK_NO_MARK],
  async run(args, ctx) {
    const { values, input, out } = ctx;
    expectArgs(args, 0, CLICK.usage);
    const x = requiredSignedInt(values, 'x', CLICK.usage);
    const y = requiredSignedInt(values, 'y', CLICK.usage);
    const button = choice('button', values.button, MOUSE_BUTTONS);
    const mark = markOf(values);
    const { exit, sent } = await act(
      ctx,
      () => input().click({ x, y }, { button, mark }),
      (options) => input().recordClick({ x, y }, { button, mark, ...options }),
      (captured, sent) =>
        out('click', { clicked: true, ...captured, ...sent }, joinText(captured.entries)),
    );
    if (exit === undefined) {
      out('click', { clicked: true, ...sent }, withWindow(`Clicked at ${x},${y}`, sent));
    } else {
      noteWindow(ctx, sent);
    }
    return exit ?? EXIT.ok;
  },
};

const PRESS: HelpLine = {
  usage: `press <keys...> [--delay <time>] ${CAPTURE_USAGE}`,
  description: [
    'Native key presses for screen reader commands: one chord ("Insert+T")',
    'or several arguments as a sequence (h h Insert+Down); --delay pauses',
    'between them;',
    WINDOW_HELP,
    ...CAPTURE_HELP,
  ],
};

const PRESS_EXPECT: HelpLine = {
  usage: 'press <keys...> --expect <target>',
  description: [
    "Send each key only while that browser's window is in front: mcp",
    '(Playwright MCP) or playwright (API 1.32); otherwise exits 2, and the',
    'error says how many keys were sent',
  ],
};

const PRESS_NO_MARK: HelpLine = { usage: 'press <keys...> --no-mark', description: NO_MARK_HELP };

export const press: Command = {
  options: ['delay', 'expect', 'no-mark', ...CAPTURE_OPTIONS],
  help: [PRESS, PRESS_EXPECT, PRESS_NO_MARK],
  async run(args, ctx) {
    const { values, input, out } = ctx;
    // Not `expectArgs`: one or more keys are allowed.
    if (args.length === 0) throw new UsageError(`Usage: ${NAME} ${PRESS.usage}`);
    const delay = optionalDuration(values, 'delay', 0);
    const expectedTarget = choice('expect', values.expect, FOCUS_TARGETS);
    // The same rule as the bridge's: a wrong key name is a usage error, not a bridge error.
    for (const chord of args) {
      const parsed = parseKeyChord(chord);
      if (!parsed.ok) throw new UsageError(`Invalid key: ${parsed.message} (key names: --help).`);
    }
    const keys = args.length === 1 ? args[0]! : args;
    const mark = markOf(values);
    const { exit, sent } = await act(
      ctx,
      () => input().pressKeys(keys, { delay, expectedTarget, mark }),
      (options) => input().recordKeys(keys, { delay, expectedTarget, mark, ...options }),
      (captured, sent) =>
        out('press', { pressed: true, ...captured, ...sent }, joinText(captured.entries)),
    );
    if (exit === undefined) {
      out('press', { pressed: true, ...sent }, withWindow(`Pressed ${args.join(' ')}`, sent));
    } else {
      noteWindow(ctx, sent);
    }
    return exit ?? EXIT.ok;
  },
};

const FOCUS_BROWSER: HelpLine = {
  usage: 'focus [--target <target>]',
  description: [
    'Bring the window of a browser the bridge started to the front, before',
    "press (Windows): --target playwright (default), the Playwright server's,",
    "or mcp, Playwright MCP's",
  ],
};

const FOCUS: HelpLine = {
  usage: `focus (--script | --geometry <json>) ${CAPTURE_USAGE}`,
  description: [
    'The fallback for a browser the bridge did not start: run the --script',
    "function in its page (the Playwright CLI's eval) and pass its result as",
    '--geometry; clicks the middle of the title bar;',
    ...CAPTURE_HELP,
  ],
};

/** What the caller runs in the page: the same script `setFocus` evaluates in the page. */
export const FOCUS_SCRIPT = `() => ${READ_GEOMETRY_SCRIPT}`;

export const focus: Command = {
  options: ['target', 'script', 'geometry', ...CAPTURE_OPTIONS],
  help: [FOCUS_BROWSER, FOCUS],
  async run(args, ctx) {
    const { values, input, out } = ctx;
    expectArgs(args, 0, FOCUS.usage);
    const target = choice('target', values.target, FOCUS_TARGETS);
    if (target !== undefined && (values.script || values.geometry !== undefined)) {
      throw new UsageError('--target goes without --script and --geometry.');
    }
    if (values.script && values.geometry !== undefined) {
      throw new UsageError(`Usage: ${NAME} ${FOCUS.usage}`);
    }
    if (!values.script && values.geometry === undefined) {
      if (CAPTURE_OPTIONS.some((option) => values[option] !== undefined)) {
        throw new UsageError('--capture and its options go with --geometry.');
      }
      const window = await input().focusBrowser(target ?? 'playwright');
      out('focus', { focused: true, window }, `Focused "${window.title}"`);
      return EXIT.ok;
    }
    if (values.script) {
      if (values.capture) throw new UsageError('--capture goes with --geometry, not --script.');
      out('focus', { script: FOCUS_SCRIPT }, FOCUS_SCRIPT);
      return EXIT.ok;
    }
    const geometry = jsonOf(values.geometry!);
    // Where the click landed, also when the recording timed out.
    let point: ScreenPoint = { x: 0, y: 0 };
    const clicked = <T extends { point: ScreenPoint }>(result: T) => {
      point = result.point;
      return result;
    };
    const timedOut = (error: unknown): never => {
      if (error instanceof SpeechTimeoutError && error.point !== undefined) point = error.point;
      throw error;
    };
    // No window is reported: the one in front before this click isn't the one the click focuses.
    const { exit } = await act(
      ctx,
      () => input().focusWindow(geometry).then(clicked).catch(badGeometry),
      (options) =>
        input().recordFocusWindow(geometry, options).then(clicked, timedOut).catch(badGeometry),
      (captured) => out('focus', { focused: true, point, ...captured }, joinText(captured.entries)),
    );
    if (exit === undefined) {
      out(
        'focus',
        { focused: true, point },
        `Focused: clicked the title bar at ${point.x},${point.y}`,
      );
    }
    return exit ?? EXIT.ok;
  },
};

/** `--no-mark`; without it, nothing, so the bridge's default applies. */
const markOf = (values: Context['values']) => (values['no-mark'] ? false : undefined);

/** `--geometry`: what the `--script` function returned, as JSON; `focusWindow` checks it. */
function jsonOf(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch (error) {
    return badGeometry(error);
  }
}

/** A `--geometry` that isn't JSON, or that `focusWindow` refused, as a usage error. */
function badGeometry(error: unknown): never {
  if (!(error instanceof SyntaxError || error instanceof FocusError)) throw error;
  throw new UsageError(
    `--geometry must be the JSON object the "focus --script" function returns ` +
      `(screenX, screenY, outerWidth, outerHeight, innerWidth, innerHeight, ` +
      `devicePixelRatio): ${error.message}`,
  );
}

/** What `--capture` recorded; `status` as the bridge reports it (docs/usage/native-input.md). */
interface Captured {
  entries: SpeechEntry[];
  truncated: boolean;
  status: 'silent' | 'no-speech' | 'timeout';
  /** The last `seq` before the action. */
  startSeq: number;
}

/**
 * Runs `action` and returns what the bridge said about the input (`sent`). With `--capture`, runs
 * `record` instead: the bridge sends the input and records the speech after it until silence
 * (docs/usage/native-input.md#capturing-the-speech-an-input-causes), so speech of earlier steps
 * can't be mistaken for its result. The recording is handed to `print`, and the exit code is
 * returned as `exit`. Speech that doesn't pause is a result too (`status: 'timeout'`, exit 1): the
 * caller has to judge what was said.
 */
async function act(
  { values, io, json }: Context,
  action: () => Promise<InputResult>,
  record: (options: InputRecordOptions) => Promise<InputRecording>,
  print: (captured: Captured, sent: InputResult) => void,
): Promise<{ exit?: number; sent: InputResult }> {
  const firstWithin = optionalDuration(values, 'first-within', 0);
  const quietFor = optionalDuration(values, 'quiet-for', 1);
  const timeout = optionalDuration(values, 'timeout', 0);
  const settle = optionalDuration(values, 'settle', 0);
  if (!values.capture) {
    if ([firstWithin, quietFor, timeout, settle].some((value) => value !== undefined)) {
      throw new UsageError(
        '--first-within, --quiet-for, --timeout and --settle only go with --capture.',
      );
    }
    return { sent: await action() };
  }
  let captured: Captured;
  let sent: InputResult;
  let failure: string | undefined;
  try {
    const recording = await record({ firstWithin, quietFor, timeout, settle });
    captured = {
      entries: recording.entries,
      truncated: recording.truncated,
      status: recording.status,
      startSeq: recording.startSeq,
    };
    sent = sentOf(recording.window);
    if (captured.truncated) io.stderr(`${NAME}: ${TRUNCATED_WARNING}\n`);
  } catch (error) {
    // A recording's timeout always says where it started.
    if (!(error instanceof SpeechTimeoutError) || error.startSeq === undefined) throw error;
    const { entries, truncated, startSeq } = error;
    // Its message already says when speech was dropped from the bridge's full buffer.
    captured = { entries, truncated, status: 'timeout', startSeq };
    sent = sentOf(error.window);
    failure = `${error.reason}; the action has happened`;
  }
  // Text mode prints nothing for no speech, rather than an empty line.
  if (json || captured.entries.length > 0) print(captured, sent);
  if (captured.entries.length === 0) io.stderr(`${NAME}: no speech after the action.\n`);
  if (failure === undefined) return { exit: EXIT.ok, sent };
  io.stderr(`${NAME}: ${failure}.\n`);
  return { exit: EXIT.timeout, sent };
}

/** Leaves the field out where the bridge can't tell, as the bridge's answer does. */
function sentOf(window: InputResult['window']): InputResult {
  return window === undefined ? {} : { window };
}

/** `text` with the window that was in front, if the bridge said. */
function withWindow(text: string, { window }: InputResult): string {
  const front = formatFrontWindow(window);
  return front === undefined ? text : `${text} (${front})`;
}

/**
 * The window of a `--capture` in text mode: on stderr, since stdout holds only speech. With
 * --json it is in the output.
 */
function noteWindow({ io, json }: Context, { window }: InputResult): void {
  const front = formatFrontWindow(window);
  if (!json && front !== undefined) io.stderr(`${NAME}: ${front}.\n`);
}

function joinText(entries: readonly SpeechEntry[]): string {
  return entries.map((e) => e.text).join('\n');
}
