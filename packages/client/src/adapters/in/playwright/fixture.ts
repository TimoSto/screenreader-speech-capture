// The Playwright fixture (docs/usage/client.md#playwright-fixture), a driving adapter:
// `playwright.ts` wires it to what main.ts builds.
import {
  test as base,
  type Page,
  type PlaywrightTestArgs,
  type PlaywrightTestOptions,
  type PlaywrightWorkerArgs,
  type PlaywrightWorkerOptions,
  type Response,
  type TestType,
} from '@playwright/test';
import type {
  ExpectWalkOptions,
  KeyWalks,
  SayAtFocusOptions,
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
import type {
  Recording,
  RecordOptions,
  SpeechCapture,
} from '../../../application/ports/in/speech-capture.js';
import { CLIENT_NAME_ENV, fixtureClientName } from '../../../domain/client-name.js';
import type { WalkStep } from '../../../domain/key-walk.js';
import type { InputResult, ScreenPoint } from '../../../domain/native-input.js';
import type { SayPattern } from '../../../domain/say-pattern.js';
import {
  SCREEN_READER_ENV,
  type ScreenReaderKeys,
  type ScreenReaderName,
} from './screen-reader-keys.js';
import { playwrightConnectOptions } from '../../../domain/playwright-endpoint.js';
import { RUN_ENV, runLabel } from '../../../domain/run-label.js';
import { checkServerVersion } from './check-version.js';
import type { RecordDefaults } from './record-defaults.js';
import { createScreenReader, type Pages } from './screen-reader.js';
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
   * (docs/usage/client.md#default-timings). `speech.record` doesn't use them, and `gotoAndListen` and
   * `recordNavigation` have times of their own. Default `{}`: the bridge's times.
   */
  speechCaptureRecordDefaults: RecordDefaults;
  /**
   * Show each `recordKeys`, `recordClick`, `gotoAndListen`, `recordNavigation`, walk and `setFocus` as a boxed `test.step` in the report,
   * with what it said, so a failure points at the test's line
   * (docs/usage/client.md#steps-in-the-report). Default `true`.
   */
  speechCaptureSteps: boolean;
  /**
   * The screen reader on the VM, which decides the keys of `keys` (docs/usage/client.md#screen-reader-keys)
   * and how long the pause is that ends a page load (docs/usage/client.md#recording-a-page-load):
   * `'nvda'` or `'jaws'` (experimental). Default: `SR_SPEECH_SCREEN_READER`, then `'nvda'`. Set it per
   * Playwright project to run one suite with both.
   */
  speechCaptureScreenReader: ScreenReaderName;
}

/** The page-bound options of a walk and of `gotoAndListen`. */
interface OnPage {
  /**
   * The page a walk's steps report the focused element of, or `gotoAndListen` opens the URL in,
   * such as a popup. Default: the current
   * one, the test's `page` or the one `setFocus` focused last.
   */
  page?: Page | undefined;
}

/**
 * The `screenReader` fixture: the screen reader's keys, what it says, and native input
 * (docs/usage/client.md#playwright-fixture). Its members work when destructured
 * (`const { recordKeys, keys } = screenReader`).
 */
export interface ScreenReader {
  /** The keys of the screen reader `speechCaptureScreenReader` names. */
  readonly keys: ScreenReaderKeys;
  /** What the screen reader said, in the test's session. */
  readonly speech: TestSpeech;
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
  walkKeys: (key: string, options: WalkKeysOptions & OnPage) => Promise<WalkStep[]>;
  /**
   * `walkKeys` with `until`: presses one chord until a step says `until` and returns that step,
   * with every step of the walk in `steps` (docs/usage/client.md#walking-with-a-key). Fails like
   * `walkKeys`.
   */
  walkTo: (key: string, until: SayPattern, options?: WalkToOptions & OnPage) => Promise<WalkToStep>;
  /**
   * Presses one chord (or a stop's own `key`) once per stop with `recordKeys` and checks each
   * press: every pattern of the stop's `say` has to match what it said (case and extra whitespace
   * ignored), no pattern of its `sayNot` may, then its `check` (such as
   * `() => expect(button).toBeFocused()`) has to pass. Returns the steps; no stops, no press
   * (docs/usage/client.md#asserting-a-walk). The first stop not met ends the walk with
   * `KeyWalkError` (`mismatch`), as do the presses that end `walkKeys`.
   */
  expectWalk: (
    key: string,
    stops: readonly WalkStop[],
    options?: ExpectWalkOptions & OnPage,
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
   * `page.goto(url)` plus what the screen reader says of the page, recorded with the times of a page
   * load (docs/usage/client.md#recording-a-page-load), which `options` override one by one. `url` is
   * resolved against `baseURL`; without it, opens the `baseURL` itself. `result` is what `goto`
   * returned. Doesn't focus the window, and doesn't fail when nothing is said.
   */
  gotoAndListen: (
    url?: string,
    options?: RecordOptions & OnPage,
  ) => Promise<Recording<Response | null>>;
  /**
   * `gotoAndListen` for any other `action` that loads a page: a reload, a link, a `goto` with
   * options or with a wait after it. Like `speech.record`, but with the times of a page load.
   */
  recordNavigation: <T>(
    action: () => T | Promise<T>,
    options?: RecordOptions,
  ) => Promise<Recording<T>>;
  /**
   * Gives a page's browser window OS-level focus, by default the current one, and makes it the
   * current page of later walks: the bridge brings it to the front
   * (docs/usage/native-input.md#bringing-the-browser-to-the-front); where it can't, a native click.
   * The test's `page` is clicked on the top-left corner of its content and then reloaded; another
   * page (a popup, a second context) is clicked on its title bar and not reloaded, so it keeps its
   * state. The test's `page` is only known if the test or a fixture asks for `page`.
   */
  setFocus: (target?: Page) => Promise<void>;
}

/** What a helper that only records with `screenReader.speech.record` needs of it. */
export type SpeechRecorder = Pick<SpeechCapture, 'record'>;

/**
 * The type of `screenReader.speech`: the library without what ends, replaces or wipes the session the
 * fixture keeps for each test. A script that needs those makes a `SpeechCaptureClient` of its own.
 */
export type TestSpeech = Omit<
  SpeechCapture,
  'startSession' | 'endSession' | 'clear' | 'deleteSession'
>;

export interface Fixtures extends SpeechCaptureOptions {
  screenReader: ScreenReader;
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
  /** Keeps the test's session, whether or not the test asks for `screenReader`. */
  speechSession: undefined;
  /**
   * The pages the test works with, which the override of `page` and `setFocus` fill. `screenReader`
   * reads them when called, so it needs no `page` itself
   * (docs/implementation/decisions.md#one-screenreader-fixture-that-does-not-depend-on-page).
   */
  speechPages: Pages;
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

    speechSession: [
      async (
        { speechClient: _client, speechSessions, speechCaptureAttach, speechCaptureMarkFailures },
        use,
        testInfo,
      ) => {
        const run = runLabel(deps.env[RUN_ENV], deps.ppid);
        await withTestSession(
          speechSessions,
          testInfo,
          { run, attach: speechCaptureAttach, markFailures: speechCaptureMarkFailures },
          () => use(undefined),
        );
      },
      // Auto: the session also covers tests that only use `page`.
      { auto: true },
    ],

    // eslint-disable-next-line no-empty-pattern -- Playwright needs the destructuring pattern.
    speechPages: async ({}, use) => {
      await use({ test: undefined, focused: undefined });
    },

    screenReader: async (
      {
        speechClient,
        speechPages,
        speechCaptureGuard,
        speechCaptureRecordDefaults,
        speechCaptureScreenReader,
        speechCaptureSteps,
      },
      use,
    ) => {
      await use(
        createScreenReader({
          client: speechClient,
          walks: deps.createWalks(speechClient),
          pages: speechPages,
          guard: speechCaptureGuard,
          recordDefaults: speechCaptureRecordDefaults,
          screenReader: speechCaptureScreenReader,
          steps: speechCaptureSteps,
        }),
      );
    },

    // Focus the window once the session runs, so its speech belongs to the test's transcript, but
    // is behind the cursor when the test starts. Overriding `page` (instead of an auto fixture that
    // needs it) opens no browser page for a test that never asks for one and has
    // `speechCaptureFocus: false`.
    page: async (
      // `speechSession` is not used here: it starts the session before the focus.
      {
        page,
        speechSession: _session,
        speechSessions,
        speechClient,
        speechPages,
        speechCaptureFocus,
      },
      use,
    ) => {
      speechPages.test = page;
      if (speechCaptureFocus) {
        await speechSessions.drainFocus(() => speechClient.setFocus(page, { reload: true }));
      }
      await use(page);
    },
  });
}
