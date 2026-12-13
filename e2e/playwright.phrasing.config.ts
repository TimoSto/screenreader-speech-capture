import { defineConfig } from '@playwright/test';
import type {
  SpeechCaptureOptions,
  SpeechCaptureWorkerOptions,
} from '@screenreader-speech-capture/client/playwright';
import { browserChannel } from './screenreader/harness/environment.js';

const name = process.env['SR_SPEECH_SCREEN_READER']?.trim() || 'nvda';
if (name !== 'nvda' && name !== 'jaws') {
  throw new Error(`SR_SPEECH_SCREEN_READER must be nvda or jaws, got "${name}"`);
}

// Records how the screen reader on the VM phrases roles, states and announcements
// (phrasing/README.md). Not a test: it asserts nothing and writes phrasing/results/.
export default defineConfig<SpeechCaptureOptions & SpeechCaptureWorkerOptions>({
  testDir: 'phrasing',
  workers: 1,
  timeout: 15 * 60_000,
  globalSetup: './screenreader/harness/preflight.ts',
  outputDir: 'test-results/phrasing',
  reporter: [['list']],
  projects: [
    { name: 'en', metadata: { lang: 'en' } },
    { name: 'de', metadata: { lang: 'de' } },
  ],
  use: {
    speechCaptureUrl: process.env['SR_SPEECH_URL'],
    speechCaptureScreenReader: name,
    speechCaptureRecordDefaults: { firstWithin: 3000, quietFor: 1200, timeout: 30_000 },
    speechCaptureAttach: 'off',
    channel: browserChannel(),
    viewport: null,
  },
});
