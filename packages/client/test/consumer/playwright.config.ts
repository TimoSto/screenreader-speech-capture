import { defineConfig } from '@playwright/test';
import type {
  SpeechCaptureOptions,
  SpeechCaptureWorkerOptions,
} from '@screenreader-speech-capture/client/playwright';

export default defineConfig<SpeechCaptureOptions & SpeechCaptureWorkerOptions>({
  testDir: 'tests',
  workers: 1,
  use: {
    speechCaptureUrl: 'http://127.0.0.1:5151',
    speechCaptureAttach: 'on-failure',
    speechCaptureExposeNetwork: '<loopback>',
  },
});
