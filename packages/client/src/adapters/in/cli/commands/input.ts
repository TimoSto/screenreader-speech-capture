import { parseKeyChord } from '@screenreader-speech-capture/shared';
import {
  FocusError,
  READ_GEOMETRY_SCRIPT,
  clickPoint,
  parseWindowGeometry,
  type InputResult,
  type WindowGeometry,
} from '../../../../domain/native-input.js';
import { CAPTURE_DEFAULTS } from '../../../../domain/capture-defaults.js';
import { SpeechTimeoutError } from '../../../../domain/errors.js';
import type {
  InputRecording,
  InputRecordOptions,
} from '../../../../application/ports/in/native-input.js';
import type { SpeechEntry } from '../../../../domain/speech-entry.js';
import { EXIT, type Command, type Context, type HelpLine } from '../command.js';
import { TRUNCATED_WARNING, formatFrontWindow } from '../format.js';
import { NAME, UsageError, expectArgs, optionalInt, requiredSignedInt } from '../options.js';

// Native input on the VM (docs/usage/native-input.md).

// The timing options take milliseconds; `<ms>` doesn't fit the 100 columns of `click`'s line.
const CAPTURE_USAGE = '[--capture [--first-within|--quiet-for|--timeout|--settle]]';
const CAPTURE_HELP = [
  '--capture prints the speech it caused, timed on the bridge: waits up to',
  '--first-within ms for the first speech, then until nothing was spoken',
  `for --quiet-for ms (default ${CAPTURE_DEFAULTS.firstWithin}, ${CAPTURE_DEFAULTS.quietFor}, ${CAPTURE_DEFAULTS.timeout}); exits 1 if speech goes`,
  'on until --timeout ms; --settle <ms> first waits for that much silence.',
  'With --json, startSeq is the --since for speech that comes later',
];
const CAPTURE_OPTIONS = ['capture', 'first-within', 'quiet-for', 'timeout', 'settle'] as const;

// What `press` and `click` say about the window, in their help.
const WINDOW_HELP = 'names the window that was in front (API 1.31, Windows);';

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
    const { button } = values;
    if (button !== undefined && button !== 'left' && button !== 'right' && button !== 'middle') {
      throw new UsageError(`--button must be left, right or middle, got "${button}".`);
    }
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
  usage: `press <keys...> [--delay <ms>] ${CAPTURE_USAGE}`,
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
    // One or more keys: more than expectArgs checks.
    if (args.length === 0) throw new UsageError(`Usage: ${NAME} ${PRESS.usage}`);
    const delay = optionalInt(values, 'delay', 0);
    const { expect: expectedTarget } = values;
    if (
      expectedTarget !== undefined &&
      expectedTarget !== 'mcp' &&
      expectedTarget !== 'playwright'
    ) {
      throw new UsageError(`--expect must be mcp or playwright, got "${expectedTarget}".`);
    }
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

const FOCUS_MCP: HelpLine = {
  usage: 'focus',
  description: [
    "Bring Playwright MCP's browser window to the front, before press: the",
    'bridge finds the window of the browser it started (Windows; API 1.21)',
  ],
};

const FOCUS: HelpLine = {
  usage: `focus (--script | --geometry <json>) ${CAPTURE_USAGE}`,
  description: [
    'The fallback for a browser the bridge did not start: run the --script',
    "function with Playwright MCP's browser_evaluate and pass its result as",
    '--geometry; clicks the middle of the title bar;',
    ...CAPTURE_HELP,
  ],
};

/** What MCP's `browser_evaluate` runs: the same script `setFocus` evaluates in the page. */
export const FOCUS_SCRIPT = `() => ${READ_GEOMETRY_SCRIPT}`;

export const focus: Command = {
  options: ['script', 'geometry', ...CAPTURE_OPTIONS],
  help: [FOCUS_MCP, FOCUS],
  async run(args, ctx) {
    const { values, input, out } = ctx;
    expectArgs(args, 0, FOCUS.usage);
    if (values.script && values.geometry !== undefined) {
      throw new UsageError(`Usage: ${NAME} ${FOCUS.usage}`);
    }
    if (!values.script && values.geometry === undefined) {
      if (CAPTURE_OPTIONS.some((option) => values[option] !== undefined)) {
        throw new UsageError('--capture and its options go with --geometry.');
      }
      const window = await input().focusMcpBrowser();
      out('focus', { focused: true, window }, `Focused "${window.title}"`);
      return EXIT.ok;
    }
    if (values.script) {
      if (values.capture) throw new UsageError('--capture goes with --geometry, not --script.');
      out('focus', { script: FOCUS_SCRIPT }, FOCUS_SCRIPT);
      return EXIT.ok;
    }
    const point = clickPoint(geometryOf(values.geometry!));
    // Not the window in front before this click: it isn't the one the click focuses.
    const { exit } = await act(
      ctx,
      () => input().click(point),
      (options) => input().recordClick(point, options),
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

/** `--geometry`: what the `--script` function returned, as JSON. */
function geometryOf(raw: string): WindowGeometry {
  try {
    return parseWindowGeometry(JSON.parse(raw));
  } catch (error) {
    if (!(error instanceof SyntaxError || error instanceof FocusError)) throw error;
    throw new UsageError(
      `--geometry must be the JSON object the "focus --script" function returns ` +
        `(screenX, screenY, outerWidth, outerHeight, innerWidth, innerHeight, ` +
        `devicePixelRatio): ${error.message}`,
    );
  }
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
 * can't be mistaken for its result; hands it to `print` and also returns the exit code (`exit`).
 * Speech that doesn't pause is a result too (`status: 'timeout'`, exit 1): what was said is what
 * the caller has to judge.
 */
async function act(
  { values, io, json }: Context,
  action: () => Promise<InputResult>,
  record: (options: InputRecordOptions) => Promise<InputRecording>,
  print: (captured: Captured, sent: InputResult) => void,
): Promise<{ exit?: number; sent: InputResult }> {
  const firstWithin = optionalInt(values, 'first-within', 0);
  const quietFor = optionalInt(values, 'quiet-for', 1);
  const timeout = optionalInt(values, 'timeout', 0);
  const settle = optionalInt(values, 'settle', 0);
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

/** Without the field where the bridge can't tell, as in its answer. */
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
