// Builds the `screenReader` fixture of a test (fixture.ts) on the test's client.
import { test as base, type Page } from '@playwright/test';
import type {
  ExpectWalkOptions,
  KeyWalks,
  SayAtFocusOptions,
  WalkHooks,
  WalkKeysOptions,
  WalkStop,
  WalkToOptions,
} from '../../../application/ports/in/key-walks.js';
import type {
  ClickOptions,
  InputRecordOptions,
  NativeInput,
  PressKeysOptions,
} from '../../../application/ports/in/native-input.js';
import type { RecordOptions, SpeechCapture } from '../../../application/ports/in/speech-capture.js';
import type { WalkStep } from '../../../domain/key-walk.js';
import type { ScreenPoint } from '../../../domain/native-input.js';
import type { SayPattern } from '../../../domain/say-pattern.js';
import type { ScreenReader } from './fixture.js';
import { readFocused } from './focused-element.js';
import { keyGuard } from './key-guard.js';
import { describeKeys, rememberSaid } from './matchers.js';
import { pageLoadTimes, withRecordDefaults, type RecordDefaults } from './record-defaults.js';
import { checkScreenReaderName, keysFor, type ScreenReaderName } from './screen-reader-keys.js';
import {
  clickTitle,
  expectWalkTitle,
  FOCUS_TITLE,
  gotoTitle,
  NAVIGATION_TITLE,
  pressTitle,
  saidTitle,
  sayAtFocusTitle,
  walkTitle,
  walkToTitle,
  stepAt,
} from './steps.js';

/** The pages of a test: its `page`, and the one `setFocus` focused last. */
export interface Pages {
  test: Page | undefined;
  focused: Page | undefined;
}

export interface ScreenReaderDeps {
  client: SpeechCapture & NativeInput;
  walks: KeyWalks;
  /** Filled after this is built, so read it only in a call. */
  pages: Pages;
  guard: boolean;
  recordDefaults: RecordDefaults;
  screenReader: ScreenReaderName;
  steps: boolean;
}

export function createScreenReader(deps: ScreenReaderDeps): ScreenReader {
  const { client, walks, pages, recordDefaults, steps } = deps;
  const guarded = keyGuard(client, deps.guard);
  const keys = () => keysFor(checkScreenReaderName(deps.screenReader));
  /** A closed page, such as a popup, is no longer the current one. */
  const currentPage = () =>
    pages.focused !== undefined && !pages.focused.isClosed() ? pages.focused : pages.test;

  /** A walk's options with the key guard and the default timings, as each press gets them. */
  const walkOptions = async <O extends PressKeysOptions & InputRecordOptions>(options: O) =>
    withRecordDefaults(await guarded(options), recordDefaults);
  const walkHooks = (page: Page | undefined, aroundPress?: AroundPress) => {
    const on = page ?? currentPage();
    return {
      readFocused: () => (on === undefined ? Promise.resolve(undefined) : readFocused(on)),
      aroundPress,
    };
  };

  /** `recordKeys` without its step. */
  const press = async (
    pressed: string | readonly string[],
    options?: PressKeysOptions & InputRecordOptions,
  ) => {
    const keyOptions = withRecordDefaults<PressKeysOptions & InputRecordOptions>(
      await guarded(options),
      recordDefaults,
    );
    const said = await client.recordKeys(pressed, keyOptions);
    rememberSaid(said, `pressed ${describeKeys(pressed)}`, keyOptions.firstWithin);
    return said;
  };

  /** `gotoAndListen` and `recordNavigation` without their step; `name` is for the matchers. */
  const load = async <T>(name: string, action: () => T | Promise<T>, options?: RecordOptions) => {
    const times = withRecordDefaults<RecordOptions>(
      options ?? {},
      pageLoadTimes(checkScreenReaderName(deps.screenReader)),
    );
    const said = await client.record(action, times);
    rememberSaid(said, name, times.firstWithin);
    return said;
  };

  // Each function below that a test calls calls `base.step` itself, without a helper in between:
  // a boxed step's errors take their stack from the frame right below the `test.step` call, so a
  // helper would point them into this file instead of the test. Steps inside them (a walk's
  // presses, what a press said) get the test's line from `stepAt`
  // (docs/implementation/decisions.md#the-fixtures-steps-point-at-the-tests-line).
  return {
    get keys() {
      return keys();
    },
    speech: client,

    click: (point, options) => client.click(point, options),
    pressKeys: async (pressed, options) => client.pressKeys(pressed, await guarded(options)),

    recordKeys: async (pressed, options) => {
      if (!steps) return press(pressed, options);
      const at = stepAt(new Error());
      return await base.step(pressTitle(pressed), () => withSaid(press(pressed, options), at), {
        box: true,
        ...at,
      });
    },

    recordClick: async (point: ScreenPoint, options?: ClickOptions & InputRecordOptions) => {
      const record = async () => {
        const clickOptions = withRecordDefaults(options ?? {}, recordDefaults);
        const said = await client.recordClick(point, clickOptions);
        rememberSaid(said, `clicked at ${point.x}, ${point.y}`, clickOptions.firstWithin);
        return said;
      };
      if (!steps) return record();
      const at = stepAt(new Error());
      return await base.step(clickTitle(point), () => withSaid(record(), at), { box: true, ...at });
    },

    gotoAndListen: async (url = '', { page, ...options } = {}) => {
      const title = gotoTitle(url);
      // The page is looked up inside the step, so a missing one is an error at the test's line too.
      const open = async () => {
        const on = page ?? currentPage();
        if (on === undefined) {
          throw new Error(
            'screenReader.gotoAndListen() has no page: ask for `page` in the test, hook or fixture that calls it, or pass `{ page }`',
          );
        }
        return load(`\`${title}\``, () => on.goto(url), options);
      };
      if (!steps) return open();
      const at = stepAt(new Error());
      return await base.step(title, () => withSaid(open(), at), { box: true, ...at });
    },

    recordNavigation: async <T>(action: () => T | Promise<T>, options?: RecordOptions) => {
      const navigate = () => load('the navigation', action, options);
      if (!steps) return navigate();
      const at = stepAt(new Error());
      return await base.step(NAVIGATION_TITLE, () => withSaid(navigate(), at), {
        box: true,
        ...at,
      });
    },

    walkKeys: async (key, { page, ...options }) => {
      const walk = async (aroundPress?: AroundPress) => {
        const each = await walkOptions<WalkKeysOptions>(options);
        const said = await walks.walkKeys(key, each, walkHooks(page, aroundPress));
        return rememberSteps(said, key, each.firstWithin);
      };
      if (!steps) return walk();
      const at = stepAt(new Error());
      return await base.step(walkTitle(key, options), () => walk(pressSteps(at)), {
        box: true,
        ...at,
      });
    },

    walkTo: async (key: string, until: SayPattern, { page, ...options } = {}) => {
      const walk = async (aroundPress?: AroundPress) => {
        const each = await walkOptions<WalkToOptions>(options);
        const reached = await walks.walkTo(key, until, each, walkHooks(page, aroundPress));
        rememberSteps(reached.steps, key, each.firstWithin);
        const pressNumber = `press ${reached.steps.length} of ${describeKeys(key)}`;
        rememberSaid(reached, pressNumber, each.firstWithin);
        return reached;
      };
      if (!steps) return walk();
      const at = stepAt(new Error());
      return await base.step(walkToTitle(key, until), () => walk(pressSteps(at)), {
        box: true,
        ...at,
      });
    },

    expectWalk: async (key: string, stops: readonly WalkStop[], { page, ...options } = {}) => {
      const walk = async (aroundPress?: AroundPress) => {
        const each = await walkOptions<ExpectWalkOptions>(options);
        const said = await walks.expectWalk(key, stops, each, walkHooks(page, aroundPress));
        const pressKeys = stops.map((stop) => stop.key ?? key);
        return rememberSteps(said, key, each.firstWithin, pressKeys);
      };
      if (!steps) return walk();
      const at = stepAt(new Error());
      return await base.step(expectWalkTitle(key, stops), () => walk(pressSteps(at)), {
        box: true,
        ...at,
      });
    },

    sayAtFocus: async (say, options) => {
      const key = keys().readFocus;
      const ask = async (aroundPress?: AroundPress) => {
        const each = await walkOptions<SayAtFocusOptions>(options ?? {});
        const said = await walks.sayAtFocus(key, say, each, { aroundPress });
        rememberSaid(said, `pressed ${describeKeys(key)}`, each.firstWithin);
        return said;
      };
      if (!steps) return ask();
      const at = stepAt(new Error());
      return await base.step(sayAtFocusTitle(say), () => ask(pressSteps(at)), { box: true, ...at });
    },

    setFocus: async (target) => {
      const on = target ?? currentPage();
      if (on === undefined) {
        throw new Error(
          'screenReader.setFocus() has no page: ask for `page` in the test or fixture, or pass one',
        );
      }
      // Only the test's page is reloaded: another one may hold state a reload loses.
      const focus = async () => {
        await client.setFocus(on, { reload: on === pages.test });
        pages.focused = on;
      };
      if (!steps) return focus();
      return await base.step(FOCUS_TITLE, focus, { box: true });
    },
  };
}

/** How a walk runs each press: {@link WalkHooks.aroundPress}. */
type AroundPress = NonNullable<WalkHooks['aroundPress']>;

/**
 * Each press of a walk as a step inside the walk's, at the test's line: the walk's box already
 * holds the stack its errors get.
 */
function pressSteps(at: ReturnType<typeof stepAt>): AroundPress {
  return (keys, press) =>
    base.step(pressTitle(keys), () => withSaid(press(), at), { box: true, ...at });
}

/** Waits for a recording and adds what it said as an empty step, so the report shows it. */
async function withSaid<R extends { text: string }>(
  recording: Promise<R>,
  at: ReturnType<typeof stepAt>,
): Promise<R> {
  const said = await recording;
  await base.step(saidTitle(said.text), () => {}, at);
  return said;
}

/**
 * Names each step of a walk for the speech matchers' messages: `press 2 of Tab`, or
 * `press 3 (Enter) of the walk with Tab` for a press of another key.
 */
function rememberSteps(
  steps: WalkStep[],
  key: string,
  firstWithin: number | undefined,
  pressKeys: readonly string[] = [],
) {
  for (const [i, step] of steps.entries()) {
    const pressKey = pressKeys[i] ?? key;
    const name =
      pressKey === key
        ? `press ${i + 1} of ${describeKeys(key)}`
        : `press ${i + 1} (${describeKeys(pressKey)}) of the walk with ${describeKeys(key)}`;
    rememberSaid(step, name, firstWithin);
  }
  return steps;
}
