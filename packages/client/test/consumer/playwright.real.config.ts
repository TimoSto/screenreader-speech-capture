import { defineConfig } from '@playwright/test';
import type {
  SpeechCaptureOptions,
  SpeechCaptureWorkerOptions,
} from '@screenreader-speech-capture/client/playwright';

// The real run against a bridge with its services on (docs/implementation/development.md#ci--releases).
export default defineConfig<SpeechCaptureOptions & SpeechCaptureWorkerOptions>({
  testDir: 'real',
  workers: 1,
  timeout: 60_000,
  use: {
    speechCaptureUrl: process.env.SMOKE_URL ?? 'http://127.0.0.1:5151',
    speechCaptureAttach: 'on-failure',
    speechCaptureExposeNetwork: '<loopback>',
  },
});
