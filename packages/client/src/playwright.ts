// Playwright fixture (docs/usage/client.md#playwright-fixture), the `./playwright` subpath export.
// A driving adapter wired here, like the CLI in `bin/`; the root entry never imports it, so
// `@playwright/test` stays an optional peer dependency.
import { test as base, expect } from '@playwright/test';
import { withTestSession, type AttachMode } from './adapters/in/playwright/test-session.js';
import { createClientConfig, SpeechCaptureClient } from './main.js';
import { playwrightEndpoint } from './domain/playwright-endpoint.js';
import { focusAndDrain } from './adapters/in/playwright/focus.js';
import { keyGuard } from './adapters/in/playwright/key-guard.js';
import { checkServerVersion } from './adapters/in/playwright/check-version.js';
import { workersWarning } from './adapters/in/playwright/workers-warning.js';
import { CLIENT_NAME_ENV, envClientName } from './domain/client-name.js';
import { RUN_ENV, runLabel } from './domain/run-label.js';
import type {
  ClickOptions,
  InputRecording,
  InputRecordOptions,
  NativeInput,
  PressKeysOptions,
} from './application/ports/in/native-input.js';
import type { SpeechCapture } from './application/ports/in/speech-capture.js';
import type { InputResult, ScreenPoint } from './domain/native-input.js';

export interface SpeechCaptureWorkerOptions {
  /** Bridge URL. Default: `SR_SPEECH_URL`, the stored URL, then `http://localhost:5151`. */
  speechCaptureUrl: string | undefined;
}

export interface SpeechCaptureOptions {
  /** Attach the speech transcript of a test to the report. Default `'always'`. */
  speechCaptureAttach: AttachMode;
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

interface Workers extends SpeechCaptureWorkerOptions {
  speechBridgeUrl: string;
}

interface Fixtures extends NativeInputFixtures, SpeechCaptureOptions {
  speech: SpeechCapture;
  speechClient: SpeechCapture & NativeInput;
  speechFocus: undefined;
  speechKeyOptions: ReturnType<typeof keyGuard>;
}

export const test = base.extend<Fixtures, Workers>({
  speechCaptureUrl: [undefined, { option: true, scope: 'worker' }],
  speechCaptureAttach: ['always', { option: true }],
  speechCaptureFocus: [true, { option: true }],
  speechCaptureGuard: [true, { option: true }],

  speechBridgeUrl: [
    async ({ speechCaptureUrl }, use, workerInfo) => {
      // Once per worker: this fixture is the first one every test needs.
      const warning = workersWarning(workerInfo.config.workers);
      if (warning !== undefined) console.warn(warning);
      const { value } = await createClientConfig().get('url', { url: speechCaptureUrl });
      await use(value);
    },
    { scope: 'worker' },
  ],

  // Connect to the bridge's Playwright server, so the browser opens on the VM's desktop where
  // the screen reader runs. `headless` is forced to false below: the server gets it from here.
  // Only `browser` uses this, so the version is checked just before that connection.
  connectOptions: [
    async ({ speechBridgeUrl }, use, workerInfo) => {
      await checkServerVersion(
        new SpeechCaptureClient({ baseUrl: speechBridgeUrl }),
        workerInfo.config.version,
      );
      await use({ wsEndpoint: playwrightEndpoint(speechBridgeUrl) });
    },
    { scope: 'worker' },
  ],
  headless: [false, { scope: 'worker' }],

  // One client per test, shared by `speech` and the native input fixtures.
  speechClient: async ({ speechBridgeUrl }, use) => {
    // With a name from the environment, workers still tell each other apart.
    const name = envClientName(process.env[CLIENT_NAME_ENV]);
    await use(
      new SpeechCaptureClient({
        baseUrl: speechBridgeUrl,
        clientName: name === undefined ? undefined : `${name} pid ${process.pid}`,
      }),
    );
  },

  speech: [
    async ({ speechClient, speechCaptureAttach }, use, testInfo) => {
      const run = runLabel(process.env[RUN_ENV], process.ppid);
      await withTestSession(speechClient, testInfo, { run, attach: speechCaptureAttach }, () =>
        use(speechClient),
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
  recordKeys: async ({ speechClient, speechKeyOptions }, use) => {
    await use(async (keys, options) =>
      speechClient.recordKeys(keys, await speechKeyOptions(options)),
    );
  },
  recordClick: async ({ speechClient }, use) => {
    await use((point, options) => speechClient.recordClick(point, options));
  },
  setFocus: async ({ speechClient, page }, use) => {
    await use(() => speechClient.setFocus(page, { reload: true }));
  },

  // Auto: focus the window once the session runs, so its speech belongs to the test's transcript,
  // but is behind the cursor when the test starts.
  speechFocus: [
    async ({ speech, setFocus, speechCaptureFocus }, use) => {
      if (speechCaptureFocus) await focusAndDrain(speech, setFocus);
      await use(undefined);
    },
    { auto: true },
  ],
});

export { expect };
export type { AttachMode, NativeInput, SpeechCapture };
