// Screen reader tests: npx playwright test -c playwright.screenreader.config.ts
import { defineConfig } from '@playwright/test';
import type {
  SpeechCaptureOptions,
  SpeechCaptureWorkerOptions,
} from '@screenreader-speech-capture/client/playwright';

export default defineConfig<SpeechCaptureOptions & SpeechCaptureWorkerOptions>({
  testDir: 'tests',
  testMatch: '**/*.sr.spec.ts',
  // One screen reader, one foreground window: tests must run one after the other.
  workers: 1,
  // Waiting for speech to pause takes time.
  timeout: 120_000,
  // The report holds each test's transcript of the screen reader.
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    // As in playwright.config.ts. The bridge's address comes from SR_SPEECH_URL or the client's
    // stored URL.
    baseURL: process.env['BASE_URL'] ?? 'http://localhost:3000',
    // The VM's browser reaches the dev server on this machine.
    speechCaptureExposeNetwork: '<loopback>',
    speechCaptureScreenReader: 'nvda',
    speechCaptureRecordDefaults: { firstWithin: 5000, quietFor: 1500 },
    channel: 'chrome',
    // The window as it is, as the screen reader's user sees it.
    viewport: null,
    trace: 'retain-on-failure',
  },
});
