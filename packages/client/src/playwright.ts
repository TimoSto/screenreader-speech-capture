// Playwright fixture (docs/usage/client.md#playwright-fixture), the `./playwright` subpath export.
// A driving adapter wired here, like the CLI in `bin/`; the root entry never imports it, so
// `@playwright/test` stays an optional peer dependency.
import { hostname } from 'node:os';
import { expect } from '@playwright/test';
import { speechCaptureTest } from './adapters/in/playwright/fixture.js';
import type { AttachMode } from './adapters/in/playwright/test-session.js';
import type { NativeInput } from './application/ports/in/native-input.js';
import type { SpeechCapture } from './application/ports/in/speech-capture.js';
import { createClientConfig, SpeechCaptureClient } from './main.js';

export const test = speechCaptureTest({
  env: process.env,
  host: hostname(),
  pid: process.pid,
  ppid: process.ppid,
  clientConfig: () => createClientConfig(),
  createClient: (options) => new SpeechCaptureClient(options),
});

export { expect };
export { KeyWalkError } from './domain/errors.js';
export type { KeyWalkFailure } from './domain/errors.js';
export type { FocusedElement, SayPattern, WalkStep, WalkStop } from './domain/key-walk.js';
export type { ExpectWalkOptions } from './adapters/in/playwright/expect-walk.js';
export type { WalkKeysOptions } from './adapters/in/playwright/walk-keys.js';
export type {
  NativeInputFixtures,
  SpeechCaptureOptions,
  SpeechCaptureWorkerOptions,
} from './adapters/in/playwright/fixture.js';
export type { AttachMode, NativeInput, SpeechCapture };
