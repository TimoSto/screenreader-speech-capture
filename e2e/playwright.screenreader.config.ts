import { defineConfig } from '@playwright/test';
import type {
  SpeechCaptureOptions,
  SpeechCaptureWorkerOptions,
} from '@screenreader-speech-capture/client/playwright';
import { browserChannel } from './screenreader/harness/environment.js';

const SCREEN_READERS = ['nvda', 'jaws'] as const;

/** The screen reader on the VM: `SR_SPEECH_SCREEN_READER`, NVDA if unset. A typo is an error. */
function screenReader(): (typeof SCREEN_READERS)[number] {
  const name = process.env['SR_SPEECH_SCREEN_READER']?.trim() || 'nvda';
  const known = SCREEN_READERS.find((reader) => reader === name);
  if (known === undefined) {
    throw new Error(
      `SR_SPEECH_SCREEN_READER must be ${SCREEN_READERS.join(' or ')}, got "${name}"`,
    );
  }
  return known;
}

// The screen reader tests of the web UI (README.md#screen-reader): run by hand against a VM, after
// `pnpm build`. screenreader/harness/preflight.ts says what is missing.
export default defineConfig<SpeechCaptureOptions & SpeechCaptureWorkerOptions>({
  testDir: 'screenreader',
  // One screen reader, one foreground window: tests must run one after the other.
  workers: 1,
  forbidOnly: Boolean(process.env['CI']),
  // The screen reader takes its time.
  timeout: 90_000,
  globalSetup: './screenreader/harness/preflight.ts',
  // Their own folders, next to the UI tests' results.
  outputDir: 'test-results/screenreader',
  // The report holds each test's transcript of the screen reader.
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/screenreader' }]],
  use: {
    // The bridge on the VM; the preflight insists on it.
    speechCaptureUrl: process.env['SR_SPEECH_URL'],
    // The keys of the client's `keys` fixture: one VM runs one screen reader, so not a project each.
    speechCaptureScreenReader: screenReader(),
    // A live session's duration changes the Monitor every second, and NVDA can then take more than
    // the bridge's 2 seconds to answer a key (docs/usage/writing-tests.md#avoid-flaky-runs). After
    // a key that changes the page, NVDA pauses before the rest of the announcement.
    speechCaptureRecordDefaults: { firstWithin: 5000, quietFor: 1500 },
    channel: browserChannel(),
    // The window as it is, as the screen reader's user sees it.
    viewport: null,
    // Recording a trace changes what JAWS says: dialogs opened silently, and the button of a closed one
    // was named (docs/usage/writing-tests.md#avoid-flaky-runs). The report has the transcript.
    trace: 'off',
  },
});
