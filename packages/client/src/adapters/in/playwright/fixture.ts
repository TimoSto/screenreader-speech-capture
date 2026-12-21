// The Playwright fixture (docs/usage/client.md#playwright-fixture), a driving adapter:
// `playwright.ts` wires it to what main.ts builds.
import {
  test as base,
  type Page,
  type PlaywrightTestArgs,
  type PlaywrightTestOptions,
  type PlaywrightWorkerArgs,
  type PlaywrightWorkerOptions,
  type TestType,
} from '@playwright/test';
import type {
  ExpectWalkOptions,
  KeyWalks,
  SayAtFocusOptions,
  WalkHooks,
  WalkKeysOptions,
  WalkStop,
  WalkToOptions,
  WalkToStep,
} from '../../../application/ports/in/key-walks.js';
import type { ManageClientConfig } from '../../../application/ports/in/manage-client-config.js';
import type {
  ClickOptions,
  InputRecording,
  InputRecordOptions,
  NativeInput,
  PressKeysOptions,
} from '../../../application/ports/in/native-input.js';
import type { PlaywrightServer } from '../../../application/ports/in/playwright-server.js';
import type { AttachMode, TestSessions } from '../../../application/ports/in/test-sessions.js';
import type { SpeechCapture } from '../../../application/ports/in/speech-capture.js';
import { CLIENT_NAME_ENV, fixtureClientName } from '../../../domain/client-name.js';
import type { WalkStep } from '../../../domain/key-walk.js';
import type { InputResult, ScreenPoint } from '../../../domain/native-input.js';
import type { SayPattern } from '../../../domain/say-pattern.js';
import {
  checkScreenReaderName,
  keysFor,
  SCREEN_READER_ENV,
  type ScreenReaderKeys,
  type ScreenReaderName,
} from './screen-reader-keys.js';
import { playwrightConnectOptions } from '../../../domain/playwright-endpoint.js';
import { RUN_ENV, runLabel } from '../../../domain/run-label.js';
import { checkServerVersion } from './check-version.js';
import { readFocused } from './focused-element.js';
import { keyGuard } from './key-guard.js';
import { describeKeys, rememberSaid } from './matchers.js';
import { withRecordDefaults, type RecordDefaults } from './record-defaults.js';
import {
  clickTitle,
  expectWalkTitle,
  FOCUS_TITLE,
  pressTitle,
  saidTitle,
  sayAtFocusTitle,
  walkTitle,
  walkToTitle,
  stepAt,
} from './steps.js';
import { withTestSession } from './test-session.js';
import { workersWarning } from './workers-warning.js';

/** What the fixture takes from the composition root. */
export interface FixtureDeps {
  /** The environment: the client name and the run label. */
  env: Readonly<Record<string, string | undefined>>;
  /** The machine and the worker process, for the client name. */
  host: string;
  pid: number;
  /** The runner's process, for the run label: workers are its children. */
  ppid: number;
  /** The stored client configuration, read once per worker for the bridge URL. */
  clientConfig(): ManageClientConfig;
  createClient(options: {
    baseUrl: string;
    clientName?: string;
  }): SpeechCapture & NativeInput & PlaywrightServer;
  /** The key walks, on the presses of `input` (the test's client). */
  createWalks(input: Pick<NativeInput, 'recordKeys'>): KeyWalks;
  /** A test's session and the focus before it, on `speech`. */
  createTestSessions(speech: SpeechCapture, warn: (message: string) => void): TestSessions;
  /** Where the fixture's warnings go (the test runner's output). */
  warn(message: string): void;
}

export interface SpeechCaptureWorkerOptions {
  /** Bridge URL. Default: `SR_SPEECH_URL`, the stored URL, then `http://localhost:5151`. */
  speechCaptureUrl: string | undefined;
  /**
   * Playwright's `exposeNetwork` for the connection to the bridge's Playwright server: hosts of
   * the test machine the browser on the VM may reach, such as `'<loopback>'` for a dev server on
   * `localhost` (docs/usage/playwright-server.md#reaching-the-app-under-test). Default: none.
   */
  speechCaptureExposeNetwork: string | undefined;
}

export interface SpeechCaptureOptions {
  /** Attach the speech transcript of a test to the report. Default `'always'`. */
  speechCaptureAttach: AttachMode;
  /**
   * Put a marker such as `Test failed: <first line of the error>` into the session of a test that
   * failed, so the web UI's speech log shows where it failed. Default `true`.
   */
  speechCaptureMarkFailures: boolean;
  /**
   * Give the browser window OS-level focus before each test (`setFocus`), so native keys reach
   * the page, and move the `speech` cursor past what that says. Default `true`; turn off where the
   * bridge has no native input.
   */
  speechCaptureFocus: boolean;
  /**
   * Let `pressKeys` and `recordKeys` send keys only while a browser of the bridge's Playwright
   * server is in front (`expectedTarget: 'playwright'`), where the bridge can check that (API
   * 1.32, Windows). Default `true`; turn off for tests that type into other windows, such as the
   * screen reader's dialogs, or pass `expectedTarget: 'any'` to one call.
   */
  speechCaptureGuard: boolean;
  /**
   * The times of `recordKeys` and `recordClick` (so also of `walkKeys`, `walkTo` and `expectWalk`)
   * where a call gives none of its own, such as `{ firstWithin: 5000, quietFor: 1500 }`
   * (docs/usage/client.md#default-timings). `speech.record` doesn't use them. Default `{}`: the
   * bridge's times.
   */
  speechCaptureRecordDefaults: RecordDefaults;
  /**
   * Show each `recordKeys`, `recordClick`, walk and `setFocus` as a boxed `test.step` in the report,
   * with what it said, so a failure points at the test's line
   * (docs/usage/client.md#steps-in-the-report). Default `true`.
   */
  speechCaptureSteps: boolean;
  /**
   * The screen reader on the VM, which decides the keys of `keys` (docs/usage/client.md#screen-reader-keys):
   * `'nvda'` or `'jaws'` (experimental). Default: `SR_SPEECH_SCREEN_READER`, then `'nvda'`. Set it per
   * Playwright project to run one suite with both.
   */
  speechCaptureScreenReader: ScreenReaderName;
}

/** The page-bound native input fixtures (docs/usage/native-input.md). */
export interface NativeInputFixtures {
  /** A native click at a screen point in physical pixels. */
  click: (point: ScreenPoint, options?: ClickOptions) => Promise<InputResult>;
  /**
   * Presses one chord (`'Insert+T'`) or a sequence (`['h', 'h']`) as native keys, only while the
   * test browser is in front (see `speechCaptureGuard`).
   */
  pressKeys: (keys: string | readonly string[], options?: PressKeysOptions) => Promise<InputResult>;
  /**
   * `pressKeys` plus the speech the keys cause, recorded on the bridge from right before the keys
   * until the speech pauses (docs/usage/native-input.md#capturing-the-speech-an-input-causes).
   * Moves the `speech` cursor past it, like `speech.record`.
   */
  recordKeys: (
    keys: string | readonly string[],
    options?: PressKeysOptions & InputRecordOptions,
  ) => Promise<InputRecording>;
  /**
   * Presses one chord (`'Tab'`, `'Shift+Tab'`, `'d'`) once per step with `recordKeys`, `max` times
   * or until a step's speech matches `until` (the rules of `say`; `max` then defaults to 20), and
   * returns what each press said and the focused element of `page` after it
   * (docs/usage/client.md#walking-with-a-key). Asserts nothing. A press that says nothing, whose
   * speech doesn't pause or that fails, and `max` presses without `until`, reject with
   * `KeyWalkError`, which holds the steps so far.
   */
  walkKeys: (key: string, options: WalkKeysOptions) => Promise<WalkStep[]>;
  /**
   * `walkKeys` with `until`: presses one chord until a step says `until` and returns that step,
   * with every step of the walk in `steps` (docs/usage/client.md#walking-with-a-key). Fails like
   * `walkKeys`.
   */
  walkTo: (key: string, until: SayPattern, options?: WalkToOptions) => Promise<WalkToStep>;
  /**
   * Presses one chord once per stop with `recordKeys` and checks each press: every pattern of the
   * stop's `say` has to match what it said (case and extra whitespace ignored), then its `check`
   * (such as `() => expect(button).toBeFocused()`) has to pass. Returns the steps
   * (docs/usage/client.md#asserting-a-walk). The first stop not met ends the walk with
   * `KeyWalkError` (`mismatch`), as do the presses that end `walkKeys`.
   */
  expectWalk: (
    key: string,
    stops: readonly WalkStop[],
    options?: ExpectWalkOptions,
  ) => Promise<WalkStep[]>;
  /**
   * Asks the screen reader what has the focus (`keys.readFocus`) until one answer says every
   * pattern of `say`, and returns that recording: for a step that stayed silent or was cut off,
   * without pressing its own key again (docs/usage/client.md#asking-for-the-focus). After `tries`
   * asks (default 3) it rejects with `SayAtFocusError`.
   */
  sayAtFocus: (
    say: SayPattern | readonly SayPattern[],
    options?: SayAtFocusOptions,
  ) => Promise<InputRecording>;
  /** `click` plus the speech the click causes, recorded on the bridge like `recordKeys`. */
  recordClick: (
    point: ScreenPoint,
    options?: ClickOptions & InputRecordOptions,
  ) => Promise<InputRecording>;
  /**
   * Gives a page's browser window OS-level focus, by default the test's `page`: the bridge brings it
   * to the front (docs/usage/native-input.md#bringing-the-browser-to-the-front); where it can't, a
   * native click. The test's `page` is clicked on the top-left corner of its content and then
   * reloaded; another page (a popup, a second context) is clicked on its title bar and not
   * reloaded, so it keeps its state.
   */
  setFocus: (target?: Page) => Promise<void>;
}

/**
 * The type of the `recordKeys` fixture, for a helper's parameter
 * (docs/usage/client.md#typing-helpers).
 */
export type RecordKeys = NativeInputFixtures['recordKeys'];
/** The type of the `recordClick` fixture. */
export type RecordClick = NativeInputFixtures['recordClick'];
/** The type of the `pressKeys` fixture. */
export type PressKeys = NativeInputFixtures['pressKeys'];
/** The type of the `click` fixture. */
export type Click = NativeInputFixtures['click'];
/** The type of the `walkKeys` fixture. */
export type WalkKeys = NativeInputFixtures['walkKeys'];
/** The type of the `walkTo` fixture. */
export type WalkTo = NativeInputFixtures['walkTo'];
/** The type of the `expectWalk` fixture. */
export type ExpectWalk = NativeInputFixtures['expectWalk'];
/** The type of the `sayAtFocus` fixture. */
export type SayAtFocus = NativeInputFixtures['sayAtFocus'];
/** The type of the `setFocus` fixture. */
export type SetFocus = NativeInputFixtures['setFocus'];
/** What a helper that records with `speech.record` needs of the `speech` fixture. */
export type SpeechRecorder = Pick<SpeechCapture, 'record'>;

/**
 * The type of the `speech` fixture: the library without what ends, replaces or wipes the session the
 * fixture keeps for each test. A script that needs those makes a `SpeechCaptureClient` of its own.
 */
export type TestSpeech = Omit<
  SpeechCapture,
  'startSession' | 'endSession' | 'clear' | 'deleteSession'
>;

export interface Fixtures extends NativeInputFixtures, SpeechCaptureOptions {
  /** The keys of the screen reader `speechCaptureScreenReader` names. */
  keys: ScreenReaderKeys;
  speech: TestSpeech;
}

// What the fixtures above are built from. `SpeechCaptureTest` leaves these out, so a test or a
// fixture of the user's can't ask for them: only the types hide them, their names stay taken.
interface InternalWorkers {
  speechBridgeUrl: string;
}

interface InternalFixtures {
  speechClient: SpeechCapture & NativeInput;
  /** The session of the test and the focus before it, on `speechClient`. */
  speechSessions: TestSessions;
  speechKeyOptions: ReturnType<typeof keyGuard>;
  /** `recordKeys` without its step. */
  speechRecordKeys: NativeInputFixtures['recordKeys'];
  /** The key walks on `speechClient`'s presses. */
  speechWalks: KeyWalks;
  /** A walk's options with the key guard and the default timings, as each press gets them. */
  speechWalkOptions: <O extends PressKeysOptions & InputRecordOptions>(options: O) => Promise<O>;
}

export type SpeechCaptureTest = TestType<
  PlaywrightTestArgs & PlaywrightTestOptions & Fixtures,
  PlaywrightWorkerArgs & PlaywrightWorkerOptions & SpeechCaptureWorkerOptions
>;

/** Playwright's `test` with the speech capture fixtures. */
export function speechCaptureTest(deps: FixtureDeps): SpeechCaptureTest {
  return base.extend<Fixtures & InternalFixtures, SpeechCaptureWorkerOptions & InternalWorkers>({
    speechCaptureUrl: [undefined, { option: true, scope: 'worker' }],
    speechCaptureExposeNetwork: [undefined, { option: true, scope: 'worker' }],
    speechCaptureAttach: ['always', { option: true }],
    speechCaptureMarkFailures: [true, { option: true }],
    speechCaptureFocus: [true, { option: true }],
    speechCaptureGuard: [true, { option: true }],
    speechCaptureRecordDefaults: [{}, { option: true }],
    speechCaptureSteps: [true, { option: true }],
    // The environment's value is checked where `keys` uses it: a typo is an error of the test.
    speechCaptureScreenReader: [
      (deps.env[SCREEN_READER_ENV]?.trim() || 'nvda') as ScreenReaderName,
      { option: true },
    ],

    keys: async ({ speechCaptureScreenReader }, use) => {
      await use(keysFor(checkScreenReaderName(speechCaptureScreenReader)));
    },

    speechBridgeUrl: [
      async ({ speechCaptureUrl }, use, workerInfo) => {
        // Once per worker: this fixture is the first one every test needs.
        const warning = workersWarning(workerInfo.config.workers);
        if (warning !== undefined) deps.warn(warning);
        const { value } = await deps.clientConfig().get('url', { url: speechCaptureUrl });
        await use(value);
      },
      { scope: 'worker' },
    ],

    // Connect to the bridge's Playwright server, so the browser opens on the VM's desktop where the
    // screen reader runs. `headless` is forced to false below, because the server takes it from the
    // client. Only `browser` uses this, so the version is checked just before that connection.
    connectOptions: [
      async ({ speechBridgeUrl, speechCaptureExposeNetwork }, use, workerInfo) => {
        await checkServerVersion(
          deps.createClient({ baseUrl: speechBridgeUrl }),
          workerInfo.config.version,
        );
        await use(playwrightConnectOptions(speechBridgeUrl, speechCaptureExposeNetwork));
      },
      { scope: 'worker' },
    ],
    headless: [false, { scope: 'worker' }],

    // One client per test, shared by `speech` and the native input fixtures.
    speechClient: async ({ speechBridgeUrl }, use) => {
      const clientName = fixtureClientName(deps.env[CLIENT_NAME_ENV], {
        host: deps.host,
        pid: deps.pid,
      });
      await use(deps.createClient({ baseUrl: speechBridgeUrl, clientName }));
    },

    speechSessions: async ({ speechClient }, use) => {
      await use(deps.createTestSessions(speechClient, (message) => deps.warn(message)));
    },

    speech: [
      async (
        { speechClient, speechSessions, speechCaptureAttach, speechCaptureMarkFailures },
        use,
        testInfo,
      ) => {
        const run = runLabel(deps.env[RUN_ENV], deps.ppid);
        await withTestSession(
          speechSessions,
          testInfo,
          { run, attach: speechCaptureAttach, markFailures: speechCaptureMarkFailures },
          () => use(speechClient),
        );
      },
      // Auto: the session also covers tests that only use `page`.
      { auto: true },
    ],

    click: async ({ speechClient }, use) => {
      await use((point, options) => speechClient.click(point, options));
    },
    speechKeyOptions: async ({ speechClient, speechCaptureGuard }, use) => {
      await use(keyGuard(speechClient, speechCaptureGuard));
    },
    pressKeys: async ({ speechClient, speechKeyOptions }, use) => {
      await use(async (keys, options) =>
        speechClient.pressKeys(keys, await speechKeyOptions(options)),
      );
    },
    speechWalks: async ({ speechClient }, use) => {
      await use(deps.createWalks(speechClient));
    },
    // The options of every press of a walk: its key guard and the default timings.
    speechWalkOptions: async ({ speechKeyOptions, speechCaptureRecordDefaults }, use) => {
      await use(async (options) =>
        withRecordDefaults(await speechKeyOptions(options), speechCaptureRecordDefaults),
      );
    },
    // Without steps: the press, its key guard and the default timings.
    speechRecordKeys: async (
      { speechClient, speechKeyOptions, speechCaptureRecordDefaults },
      use,
    ) => {
      await use(async (keys, options) => {
        const keyOptions = withRecordDefaults<PressKeysOptions & InputRecordOptions>(
          await speechKeyOptions(options),
          speechCaptureRecordDefaults,
        );
        const said = await speechClient.recordKeys(keys, keyOptions);
        rememberSaid(said, `pressed ${describeKeys(keys)}`, keyOptions.firstWithin);
        return said;
      });
    },

    // Each function below that a test calls calls `base.step` itself, without a helper in between:
    // a boxed step's errors take their stack from the frame right below the `test.step` call, so a
    // helper would point them into this file instead of the test. Steps inside them (a walk's
    // presses, what a press said) get the test's line from `stepAt`
    // (docs/implementation/decisions.md#the-fixtures-steps-point-at-the-tests-line).
    recordKeys: async ({ speechRecordKeys, speechCaptureSteps }, use) => {
      await use(async (keys, options) => {
        if (!speechCaptureSteps) return speechRecordKeys(keys, options);
        const at = stepAt(new Error());
        return await base.step(
          pressTitle(keys),
          () => withSaid(speechRecordKeys(keys, options), at),
          { box: true, ...at },
        );
      });
    },
    walkKeys: async ({ speechWalkOptions, speechWalks, page, speechCaptureSteps }, use) => {
      const walk = async (key: string, options: WalkKeysOptions, aroundPress?: AroundPress) => {
        const walkOptions = await speechWalkOptions(options);
        const hooks = { readFocused: () => readFocused(page), aroundPress };
        return rememberSteps(
          await speechWalks.walkKeys(key, walkOptions, hooks),
          key,
          walkOptions.firstWithin,
        );
      };
      await use(async (key, options) => {
        if (!speechCaptureSteps) return walk(key, options);
        const at = stepAt(new Error());
        return await base.step(walkTitle(key, options), () => walk(key, options, pressSteps(at)), {
          box: true,
          ...at,
        });
      });
    },
    walkTo: async ({ speechWalkOptions, speechWalks, page, speechCaptureSteps }, use) => {
      const walk = async (
        key: string,
        until: SayPattern,
        options: WalkToOptions | undefined,
        aroundPress?: AroundPress,
      ) => {
        const walkOptions = await speechWalkOptions(options ?? {});
        const hooks = { readFocused: () => readFocused(page), aroundPress };
        const reached = await speechWalks.walkTo(key, until, walkOptions, hooks);
        const { firstWithin } = walkOptions;
        rememberSteps(reached.steps, key, firstWithin);
        rememberSaid(reached, `press ${reached.steps.length} of ${describeKeys(key)}`, firstWithin);
        return reached;
      };
      await use(async (key, until, options) => {
        if (!speechCaptureSteps) return walk(key, until, options);
        const at = stepAt(new Error());
        return await base.step(
          walkToTitle(key, until),
          () => walk(key, until, options, pressSteps(at)),
          { box: true, ...at },
        );
      });
    },
    expectWalk: async ({ speechWalkOptions, speechWalks, page, speechCaptureSteps }, use) => {
      const walk = async (
        key: string,
        stops: readonly WalkStop[],
        options: ExpectWalkOptions | undefined,
        aroundPress?: AroundPress,
      ) => {
        const walkOptions = await speechWalkOptions(options ?? {});
        const hooks = { readFocused: () => readFocused(page), aroundPress };
        return rememberSteps(
          await speechWalks.expectWalk(key, stops, walkOptions, hooks),
          key,
          walkOptions.firstWithin,
        );
      };
      await use(async (key, stops, options) => {
        if (!speechCaptureSteps) return walk(key, stops, options);
        const at = stepAt(new Error());
        return await base.step(
          expectWalkTitle(key, stops.length),
          () => walk(key, stops, options, pressSteps(at)),
          { box: true, ...at },
        );
      });
    },
    sayAtFocus: async ({ speechWalkOptions, speechWalks, keys, speechCaptureSteps }, use) => {
      const ask = async (
        say: SayPattern | readonly SayPattern[],
        options: SayAtFocusOptions | undefined,
        aroundPress?: AroundPress,
      ) => {
        const askOptions = await speechWalkOptions(options ?? {});
        const key = keys.readFocus;
        const said = await speechWalks.sayAtFocus(key, say, askOptions, { aroundPress });
        rememberSaid(said, `pressed ${describeKeys(key)}`, askOptions.firstWithin);
        return said;
      };
      await use(async (say, options) => {
        if (!speechCaptureSteps) return ask(say, options);
        const at = stepAt(new Error());
        return await base.step(sayAtFocusTitle(say), () => ask(say, options, pressSteps(at)), {
          box: true,
          ...at,
        });
      });
    },
    recordClick: async ({ speechClient, speechCaptureRecordDefaults, speechCaptureSteps }, use) => {
      const record = async (
        point: ScreenPoint,
        options: (ClickOptions & InputRecordOptions) | undefined,
      ) => {
        const clickOptions = withRecordDefaults(options ?? {}, speechCaptureRecordDefaults);
        const said = await speechClient.recordClick(point, clickOptions);
        rememberSaid(said, `clicked at ${point.x}, ${point.y}`, clickOptions.firstWithin);
        return said;
      };
      await use(async (point, options) => {
        if (!speechCaptureSteps) return record(point, options);
        const at = stepAt(new Error());
        return await base.step(clickTitle(point), () => withSaid(record(point, options), at), {
          box: true,
          ...at,
        });
      });
    },
    setFocus: async ({ speechClient, page, speechCaptureSteps }, use) => {
      await use(async (target = page) => {
        // Only the test's page is reloaded: another one may hold state a reload loses.
        const focus = () => speechClient.setFocus(target, { reload: target === page });
        if (!speechCaptureSteps) return focus();
        return await base.step(FOCUS_TITLE, focus, { box: true });
      });
    },

    // Focus the window once the session runs, so its speech belongs to the test's transcript, but
    // is behind the cursor when the test starts. Overriding `page` (instead of an auto fixture that
    // needs it) opens no browser page for a test that never asks for one and has
    // `speechCaptureFocus: false`.
    page: async (
      // `speech` is not used here: it starts the session before the focus.
      { page, speech: _session, speechSessions, speechClient, speechCaptureFocus },
      use,
    ) => {
      if (speechCaptureFocus) {
        await speechSessions.drainFocus(() => speechClient.setFocus(page, { reload: true }));
      }
      await use(page);
    },
  });
}

/** Where the steps inside a fixture's step are shown: the test's line. */
type StepAt = ReturnType<typeof stepAt>;

/** How a walk runs each press: {@link WalkHooks.aroundPress}. */
type AroundPress = NonNullable<WalkHooks['aroundPress']>;

/**
 * Each press of a walk as a step inside the walk's, at the test's line: the walk's box already
 * holds the stack its errors get.
 */
function pressSteps(at: StepAt): AroundPress {
  return (keys, press) =>
    base.step(pressTitle(keys), () => withSaid(press(), at), { box: true, ...at });
}

/** Waits for a recording and adds what it said as an empty step, so the report shows it. */
async function withSaid<R extends { text: string }>(recording: Promise<R>, at: StepAt): Promise<R> {
  const said = await recording;
  await base.step(saidTitle(said.text), () => {}, at);
  return said;
}

/** Names each step of a walk for the speech matchers' messages. */
function rememberSteps(steps: WalkStep[], key: string, firstWithin: number | undefined) {
  for (const [i, step] of steps.entries()) {
    rememberSaid(step, `press ${i + 1} of ${describeKeys(key)}`, firstWithin);
  }
  return steps;
}
