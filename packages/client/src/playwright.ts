// Playwright fixture (docs/usage/client.md#playwright-fixture), the `./playwright` subpath export.
// A driving adapter wired here, like the CLI in `bin/`; the root entry never imports it, so
// `@playwright/test` stays an optional peer dependency.
import { hostname } from 'node:os';
import { expect as baseExpect } from '@playwright/test';
import { speechCaptureTest } from './adapters/in/playwright/fixture.js';
import { speechMatchers } from './adapters/in/playwright/matchers.js';
import type { NativeInput } from './application/ports/in/native-input.js';
import type { SpeechCapture } from './application/ports/in/speech-capture.js';
import type { AttachMode } from './application/ports/in/test-sessions.js';
import {
  createClientConfig,
  createKeyWalks,
  createTestSessions,
  SpeechCaptureClient,
  warn,
} from './main.js';

export const test = speechCaptureTest({
  env: process.env,
  host: hostname(),
  pid: process.pid,
  ppid: process.ppid,
  clientConfig: () => createClientConfig(),
  createClient: (options) => new SpeechCaptureClient(options),
  createWalks: createKeyWalks,
  createTestSessions,
  warn,
});

/**
 * Playwright's `expect` with the speech matchers `toSay` and `toSayInOrder`
 * (docs/usage/client.md#asserting-what-was-said).
 */
export const expect = baseExpect.extend(speechMatchers);
export { KeyWalkError, SayAtFocusError, ScreenReaderKeyError } from './domain/errors.js';
export type {
  HeadingLevel,
  ScreenReaderCommand,
  ScreenReaderKeys,
  ScreenReaderName,
} from './adapters/in/playwright/screen-reader-keys.js';
export type { FocusAsk, KeyWalkFailure } from './domain/errors.js';
export type { FocusedElement, WalkStep } from './domain/key-walk.js';
export type { SayPattern, WordsPattern } from './domain/say-pattern.js';
export type { Said, SaidText } from './domain/said.js';
export type { SayOptions } from './adapters/in/playwright/matchers.js';
export type {
  ExpectWalkOptions,
  SayAtFocusOptions,
  WalkCount,
  WalkKeysOptions,
  WalkPressOptions,
  WalkStop,
  WalkToOptions,
  WalkToStep,
  WalkUntil,
} from './application/ports/in/key-walks.js';
export type { RecordDefaults } from './adapters/in/playwright/record-defaults.js';
export type {
  Click,
  ExpectWalk,
  NativeInputFixtures,
  PressKeys,
  RecordClick,
  RecordKeys,
  SayAtFocus,
  SetFocus,
  SpeechCaptureOptions,
  SpeechCaptureWorkerOptions,
  SpeechRecorder,
  TestSpeech,
  WalkKeys,
  WalkTo,
} from './adapters/in/playwright/fixture.js';
export type { AttachMode, NativeInput, SpeechCapture };
