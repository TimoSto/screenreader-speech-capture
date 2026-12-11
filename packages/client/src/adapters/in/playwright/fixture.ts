// The Playwright fixture (docs/usage/client.md#playwright-fixture), a driving adapter:
// `playwright.ts` wires it to what main.ts builds.
import {
  test as base,
  type PlaywrightTestArgs,
  type PlaywrightTestOptions,
  type PlaywrightWorkerArgs,
  type PlaywrightWorkerOptions,
  type TestType,
} from '@playwright/test';
import type { ManageClientConfig } from '../../../application/ports/in/manage-client-config.js';
import type {
  ClickOptions,
  InputRecording,
  InputRecordOptions,
  NativeInput,
  PressKeysOptions,
} from '../../../application/ports/in/native-input.js';
import type { PlaywrightServer } from '../../../application/ports/in/playwright-server.js';
import type { SpeechCapture } from '../../../application/ports/in/speech-capture.js';
import { CLIENT_NAME_ENV, fixtureClientName } from '../../../domain/client-name.js';
import type { WalkStep } from '../../../domain/key-walk.js';
import type { InputResult, ScreenPoint } from '../../../domain/native-input.js';
import type { SayPattern } from '../../../domain/say-pattern.js';
import { playwrightConnectOptions } from '../../../domain/playwright-endpoint.js';
import { RUN_ENV, runLabel } from '../../../domain/run-label.js';
import { checkServerVersion } from './check-version.js';
import { expectWalk, type ExpectWalkOptions, type WalkStop } from './expect-walk.js';
import { withFirstWithin } from './first-within.js';
import { focusAndDrain } from './focus.js';
import { readFocused } from './focused-element.js';
import { keyGuard } from './key-guard.js';
import { describeKeys, rememberSaid } from './matchers.js';
import { withTestSession, type AttachMode } from './test-session.js';
import {
  walkKeys,
  walkTo,
  type WalkKeysOptions,
  type WalkTo,
  type WalkToOptions,
} from './walk-keys.js';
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
}

export interface SpeechCaptureWorkerOptions {
  /** Bridge URL. Default: `SR_SPEECH_URL`, the stored URL, then `http://localhost:5151`. */
  speechCaptureUrl: string | undefined;
  /**
   * Playwright's `exposeNetwork` for the connection to the bridge's Playwright server: hosts of
   * the test machine the browser on the VM may reach, such as `'<loopback>'` for a dev server on
   * `localhost` (docs/usage/playwright-mcp.md#reaching-the-app-under-test). Default: none.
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
   * Milliseconds `recordKeys` and `recordClick` (so also `walkKeys` and `expectWalk`) wait for the
   * first speech, where a call gives no `firstWithin` of its own. Not set: the bridge's default,
   * 2000. Raise it where the screen reader can be slow to answer, such as on a page that changes
   * every second.
   */
  speechCaptureFirstWithin: number | undefined;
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
  walkTo: (key: string, until: SayPattern, options?: WalkToOptions) => Promise<WalkTo>;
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
  /** `click` plus the speech the click causes, recorded on the bridge like `recordKeys`. */
  recordClick: (
    point: ScreenPoint,
    options?: ClickOptions & InputRecordOptions,
  ) => Promise<InputRecording>;
  /**
   * Gives the page's browser window OS-level focus: the bridge brings it to the front
   * (docs/usage/native-input.md#bringing-the-browser-to-the-front); where it can't, a native
   * click on the top-left corner of the page content, then a reload of the page.
   */
  setFocus: () => Promise<void>;
}

export interface Workers extends SpeechCaptureWorkerOptions {
  speechBridgeUrl: string;
}

export interface Fixtures extends NativeInputFixtures, SpeechCaptureOptions {
  speech: SpeechCapture;
  speechClient: SpeechCapture & NativeInput;
  speechKeyOptions: ReturnType<typeof keyGuard>;
}

export type SpeechCaptureTest = TestType<
  PlaywrightTestArgs & PlaywrightTestOptions & Fixtures,
  PlaywrightWorkerArgs & PlaywrightWorkerOptions & Workers
>;

/** Playwright's `test` with the speech capture fixtures. */
export function speechCaptureTest(deps: FixtureDeps): SpeechCaptureTest {
  return base.extend<Fixtures, Workers>({
    speechCaptureUrl: [undefined, { option: true, scope: 'worker' }],
    speechCaptureExposeNetwork: [undefined, { option: true, scope: 'worker' }],
    speechCaptureAttach: ['always', { option: true }],
    speechCaptureMarkFailures: [true, { option: true }],
    speechCaptureFocus: [true, { option: true }],
    speechCaptureGuard: [true, { option: true }],
    speechCaptureFirstWithin: [undefined, { option: true }],

    speechBridgeUrl: [
      async ({ speechCaptureUrl }, use, workerInfo) => {
        // Once per worker: this fixture is the first one every test needs.
        const warning = workersWarning(workerInfo.config.workers);
        if (warning !== undefined) console.warn(warning);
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

    speech: [
      async ({ speechClient, speechCaptureAttach, speechCaptureMarkFailures }, use, testInfo) => {
        const run = runLabel(deps.env[RUN_ENV], deps.ppid);
        await withTestSession(
          speechClient,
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
    recordKeys: async ({ speechClient, speechKeyOptions, speechCaptureFirstWithin }, use) => {
      await use(async (keys, options) => {
        const keyOptions = withFirstWithin(
          await speechKeyOptions(options),
          speechCaptureFirstWithin,
        );
        const said = await speechClient.recordKeys(keys, keyOptions);
        rememberSaid(
          said,
          `pressed ${describeKeys(keys)}`,
          options?.firstWithin ?? speechCaptureFirstWithin,
        );
        return said;
      });
    },
    walkKeys: async ({ recordKeys, page, speechCaptureFirstWithin }, use) => {
      await use(async (key, options) =>
        rememberSteps(
          await walkKeys({ recordKeys, readFocused: () => readFocused(page) }, key, options),
          key,
          options.firstWithin ?? speechCaptureFirstWithin,
        ),
      );
    },
    walkTo: async ({ recordKeys, page, speechCaptureFirstWithin }, use) => {
      await use(async (key, until, options) => {
        const reached = await walkTo(
          { recordKeys, readFocused: () => readFocused(page) },
          key,
          until,
          options,
        );
        const firstWithin = options?.firstWithin ?? speechCaptureFirstWithin;
        rememberSteps(reached.steps, key, firstWithin);
        rememberSaid(reached, `press ${reached.steps.length} of ${describeKeys(key)}`, firstWithin);
        return reached;
      });
    },
    expectWalk: async ({ recordKeys, page, speechCaptureFirstWithin }, use) => {
      await use(async (key, stops, options) =>
        rememberSteps(
          await expectWalk(
            { recordKeys, readFocused: () => readFocused(page) },
            key,
            stops,
            options,
          ),
          key,
          options?.firstWithin ?? speechCaptureFirstWithin,
        ),
      );
    },
    recordClick: async ({ speechClient, speechCaptureFirstWithin }, use) => {
      await use(async (point, options) => {
        const clickOptions = withFirstWithin(options ?? {}, speechCaptureFirstWithin);
        const said = await speechClient.recordClick(point, clickOptions);
        rememberSaid(said, `clicked at ${point.x}, ${point.y}`, clickOptions.firstWithin);
        return said;
      });
    },
    setFocus: async ({ speechClient, page }, use) => {
      await use(() => speechClient.setFocus(page, { reload: true }));
    },

    // Focus the window once the session runs, so its speech belongs to the test's transcript, but
    // is behind the cursor when the test starts. Overriding `page` (instead of an auto fixture that
    // needs it) opens no browser page for a test that never asks for one and has
    // `speechCaptureFocus: false`.
    page: async ({ page, speech, speechClient, speechCaptureFocus }, use) => {
      if (speechCaptureFocus) {
        await focusAndDrain(speech, () => speechClient.setFocus(page, { reload: true }));
      }
      await use(page);
    },
  });
}

/** Names each step of a walk for the speech matchers' messages. */
function rememberSteps(steps: WalkStep[], key: string, firstWithin: number | undefined) {
  for (const [i, step] of steps.entries()) {
    rememberSaid(step, `press ${i + 1} of ${describeKeys(key)}`, firstWithin);
  }
  return steps;
}
