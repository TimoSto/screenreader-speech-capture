import * as v from 'valibot';
import { API_LIMITS } from './rules/limits.js';
import { FOCUS_TARGETS, MOUSE_BUTTONS } from './rules/vocabulary.js';
import { integer } from './schema-helpers.js';
import { SpeechEntrySchema } from './speech.js';

const { coordinate, delayMs, maxKeys } = API_LIMITS.input;
const CAPTURE = API_LIMITS.capture;

const ms = (min: number, max: number, description: string) =>
  v.pipe(
    v.optional(v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max))),
    v.description(description),
  );

export const CaptureOptionsSchema = v.pipe(
  v.strictObject({
    quietForMs: ms(
      CAPTURE.quietForMs.min,
      CAPTURE.quietForMs.max,
      'The capture ends when nothing was spoken for this long, counted from the last speech, but ' +
        `not before the whole input was sent. ${CAPTURE.quietForMs.default} if omitted.`,
    ),
    firstWithinMs: ms(
      0,
      CAPTURE.firstWithinMs.max,
      'How long the first speech may take after the input; none in that time is `no-speech`. ' +
        `${CAPTURE.firstWithinMs.default} if omitted.`,
    ),
    timeoutMs: ms(
      0,
      CAPTURE.timeoutMs.max,
      'Longest capture, counted from the input; speech that goes on until then is `timeout`. ' +
        `${CAPTURE.timeoutMs.default} if omitted.`,
    ),
    settleMs: ms(
      0,
      CAPTURE.settleMs.max,
      'Before the input, wait until nothing was spoken for this long (at most `timeoutMs`), so ' +
        'speech still trailing from an earlier step is not captured. The input is sent after ' +
        '`timeoutMs` even if the speech did not pause. The request waits before it joins the ' +
        'input queue, so other input is not held up and may go first; in the queue it waits ' +
        `again for speech that came meanwhile, at most ${CAPTURE.settleHoldMs / 1000} second. ` +
        '0 (no wait) if omitted.',
    ),
  }),
  v.description(
    'Records the speech the input causes and answers with it (`InputCapture` instead of ' +
      '`InputResult`). Times are in milliseconds and measured on the bridge, from when it ' +
      'received the speech. Added in API 1.19.',
  ),
);

/** The `capture` of `POST /api/v1/input/click` and `POST /api/v1/input/keys`. */
export type CaptureOptionsDto = v.InferOutput<typeof CaptureOptionsSchema>;

const capture = v.optional(CaptureOptionsSchema);

const mark = v.pipe(
  v.optional(v.boolean()),
  v.description(
    'Put a marker into the speech log right before the input is sent (`keys: Tab`, ' +
      '`click: left 640,12`), `true` if omitted ' +
      '(docs/usage/native-input.md#markers-in-the-speech-log). Added in API 1.34.',
  ),
);

/** The fields of a window in an answer; the title's description differs. */
const windowEntries = (title: string) => ({
  title: v.pipe(v.string(), v.description(title)),
  pid: v.pipe(integer(1), v.description('The process that owns the window.')),
});

export const ForegroundWindowSchema = v.pipe(
  v.object(windowEntries('The window title, empty for a window without one.')),
  v.description('The foreground window on the machine the bridge runs on. Added in API 1.31.'),
);

/** The window that was in front when input was sent. */
export type ForegroundWindowDto = v.InferOutput<typeof ForegroundWindowSchema>;

/** `window` of the answers of `POST /input/click` and `POST /input/keys`. */
const inputWindow = v.pipe(
  v.optional(v.nullable(ForegroundWindowSchema)),
  v.description(
    'The window that was in front right before the input was sent (after `settleMs`, before the ' +
      'first chord), so the one that got the keys unless it changed since. `null`: no window was ' +
      'in front. Missing: the bridge cannot tell (not Windows, `koffi` not loaded, or reading it ' +
      'failed). Added in API 1.31.',
  ),
);

export const InputResultSchema = v.pipe(
  v.object({ window: inputWindow }),
  v.description(
    'The answer of `POST /input/click` and `POST /input/keys` without `capture`. Added in API ' +
      '1.31; before, they answered `204`.',
  ),
);

/** `POST /api/v1/input/click` and `POST /api/v1/input/keys` without `capture`. */
export type InputResultDto = v.InferOutput<typeof InputResultSchema>;

export const WrongWindowDetailsSchema = v.pipe(
  v.object({
    expectedTarget: v.pipe(v.string(), v.description("The request's `expectedTarget`.")),
    sentChords: v.pipe(
      integer(0),
      v.description('How many chords were sent before the bridge stopped.'),
    ),
    totalChords: v.pipe(integer(1), v.description('How many chords the request had.')),
    window: v.pipe(
      v.optional(v.nullable(ForegroundWindowSchema)),
      v.description(
        'The window that was in front instead. `null`: no window was in front. Missing: the ' +
          'bridge read no window.',
      ),
    ),
  }),
  v.description('The `error.details` of `WRONG_WINDOW`. Added in API 1.32.'),
);

/** The `error.details` of `409 WRONG_WINDOW` from `POST /api/v1/input/keys`. */
export type WrongWindowDetailsDto = v.InferOutput<typeof WrongWindowDetailsSchema>;

export const INPUT_CAPTURE_STATUSES = ['silent', 'no-speech', 'timeout'] as const;

export const InputCaptureSchema = v.pipe(
  v.object({
    status: v.pipe(
      v.picklist(INPUT_CAPTURE_STATUSES),
      v.description(
        '`silent`: speech came and paused for `quietForMs`. `no-speech`: nothing was spoken ' +
          'within `firstWithinMs`. `timeout`: the speech went on until `timeoutMs`; `entries` ' +
          'holds what was said until then. The input was sent in every case.',
      ),
    ),
    startSeq: v.pipe(
      v.pipe(v.number(), v.integer(), v.minValue(0)),
      v.description(
        'The `seq` of the newest entry right before the input was sent, since API 1.34 the ' +
          "input's own marker unless it said `mark: false`: the capture holds the speech after it.",
      ),
    ),
    entries: v.pipe(
      v.array(SpeechEntrySchema),
      v.description(
        `The speech entries (no markers) after \`startSeq\`, oldest first, at most the first ${CAPTURE.entries}.`,
      ),
    ),
    omitted: v.pipe(
      v.pipe(v.number(), v.integer(), v.minValue(0)),
      v.description('How many later speech entries were left out.'),
    ),
    truncated: v.pipe(
      v.boolean(),
      v.description(
        'Always `false` since API 1.45: a clear or a full buffer no longer takes speech out of a ' +
          'capture. Before, `true` when entries after `startSeq` were dropped from the full buffer. ' +
          '`omitted` tells whether later entries were left out.',
      ),
    ),
    window: inputWindow,
  }),
  v.description(
    'The answer of `POST /input/click` and `POST /input/keys` with `capture`. Added in API 1.19.',
  ),
);

/** `POST /api/v1/input/click` and `POST /api/v1/input/keys` with `capture`. */
export type InputCaptureDto = v.InferOutput<typeof InputCaptureSchema>;

export const ClickRequestSchema = v.pipe(
  v.strictObject({
    x: v.pipe(
      v.number(),
      v.integer(),
      v.minValue(-coordinate),
      v.maxValue(coordinate),
      v.description('Screen x in physical pixels.'),
      v.examples([640]),
    ),
    y: v.pipe(
      v.number(),
      v.integer(),
      v.minValue(-coordinate),
      v.maxValue(coordinate),
      v.description('Screen y in physical pixels.'),
      v.examples([12]),
    ),
    button: v.pipe(
      v.optional(v.picklist(MOUSE_BUTTONS)),
      v.description('Mouse button, `left` if omitted.'),
    ),
    mark,
    capture,
  }),
  v.description(
    '`POST /input/click`: a native mouse click at a screen point, to give a window the focus. ' +
      'Added in API 1.14.',
  ),
);

/** `POST /api/v1/input/click` */
export type ClickRequestDto = v.InferOutput<typeof ClickRequestSchema>;

export const KeysRequestSchema = v.pipe(
  v.strictObject({
    keys: v.pipe(
      v.union([
        v.pipe(v.string(), v.nonEmpty()),
        v.pipe(v.array(v.pipe(v.string(), v.nonEmpty())), v.minLength(1), v.maxLength(maxKeys)),
      ]),
      v.description(
        'One chord (`Insert+T`) or a sequence of chords (`["h", "h", "Insert+Down"]`). Chords ' +
          'join modifiers (`Control`, `Shift`, `Alt`, `Win`, `Insert`, `CapsLock`) and one key ' +
          'with `+`. Names are case-insensitive (docs/usage/native-input.md#key-names); the ' +
          'numpad keys (`numpad7`, `numpadEnter`, …) since API 1.30. ' +
          `At most ${maxKeys} chords.`,
      ),
      v.examples(['Insert+T']),
    ),
    delayMs: v.pipe(
      v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(delayMs.max))),
      v.description(
        `Pause between the chords of a sequence in milliseconds, ${delayMs.default} if omitted.`,
      ),
    ),
    expectedTarget: v.pipe(
      v.optional(v.picklist(FOCUS_TARGETS)),
      v.description(
        'Only send the keys while a window of this browser is in front: `playwright` (the ' +
          'Playwright server). Checked before every chord; otherwise, and ' +
          'where the bridge cannot tell, `409 WRONG_WINDOW` and no further chord is sent ' +
          '(docs/usage/native-input.md#requiring-a-target-window). Added in API 1.32.',
      ),
    ),
    mark,
    capture,
  }),
  v.description('`POST /input/keys`: send key presses to the focused window. Added in API 1.14.'),
);

/** `POST /api/v1/input/keys` */
export type KeysRequestDto = v.InferOutput<typeof KeysRequestSchema>;

export const FocusRequestSchema = v.pipe(
  v.strictObject({
    target: v.pipe(
      v.picklist(FOCUS_TARGETS),
      v.description('Whose browser: `playwright` (the Playwright server).'),
    ),
    title: v.pipe(
      v.optional(
        v.pipe(v.string(), v.minLength(1), v.maxLength(API_LIMITS.input.focusTitleLength)),
      ),
      v.description(
        'Only a window whose title contains this text, for example a marker the caller put into ' +
          '`document.title`. Without it, the front-most window of the target.',
      ),
    ),
  }),
  v.description(
    '`POST /input/focus`: bring a browser window the bridge started to the front. Added in API 1.21.',
  ),
);

/** `POST /api/v1/input/focus` */
export type FocusRequestDto = v.InferOutput<typeof FocusRequestSchema>;

export const FocusedWindowSchema = v.pipe(
  v.object(windowEntries('The window title.')),
  v.description('The window `POST /input/focus` brought to the front. Added in API 1.21.'),
);

/** The answer of `POST /api/v1/input/focus`. */
export type FocusedWindowDto = v.InferOutput<typeof FocusedWindowSchema>;
