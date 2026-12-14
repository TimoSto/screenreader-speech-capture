// Composition root: the only place that knows the driven adapters. `playwright.ts` and
// `bin/cli.ts` are the other entry points; they wire their driving adapter to what this exports
// (docs/implementation/architecture.md#client-hexagonal).
import { hostname } from 'node:os';
import { SystemClock } from './adapters/out/clock/system-clock.js';
import { FsClientConfigStore } from './adapters/out/fs-config/fs-client-config-store.js';
import { clientConfigFile } from './adapters/out/fs-config/paths.js';
import { FetchBridgeApi } from './adapters/out/http/fetch-bridge-api.js';
import { FsDossierStore } from './adapters/out/fs-dossier/fs-dossier-store.js';
import { FsApprovalStore } from './adapters/out/fs-guard/fs-approval-store.js';
import { FsRunStore } from './adapters/out/fs-guard/fs-run-store.js';
import { skillsDir } from './adapters/out/fs-guard/paths.js';
import type { GuardRuns } from './application/ports/in/guard-runs.js';
import type { KeyWalks } from './application/ports/in/key-walks.js';
import type { TestSessions } from './application/ports/in/test-sessions.js';
import { RunGuardService } from './application/services/run-guard-service.js';
import type { ManageClientConfig } from './application/ports/in/manage-client-config.js';
import type { PlaywrightServer } from './application/ports/in/playwright-server.js';
import type { ValidateDossier } from './application/ports/in/validate-dossier.js';
import type {
  ClearOptions,
  EndSessionOptions,
  FindMarkerOptions,
  MarkOptions,
  GetSpeechOptions,
  GetTextOptions,
  OnSpeechOptions,
  ReadyOptions,
  Recording,
  RecordOptions,
  SilenceOptions,
  SilenceResult,
  SpeechCapture,
  StartSessionOptions,
  WaitOptions,
} from './application/ports/in/speech-capture.js';
import type {
  ClickOptions,
  FocusablePage,
  InputRecording,
  InputRecordOptions,
  NativeInput,
  PressKeysOptions,
  SetFocusOptions,
  WindowFocusClick,
  WindowFocusRecording,
} from './application/ports/in/native-input.js';
import { ClientConfigService } from './application/services/client-config-service.js';
import { DossierService } from './application/services/dossier-service.js';
import { KeyWalkService } from './application/services/key-walk-service.js';
import {
  TestSessionService,
  type TestSessionServiceDeps,
} from './application/services/test-session-service.js';
import { NativeInputService } from './application/services/native-input-service.js';
import { SpeechCaptureService } from './application/services/speech-capture-service.js';
import { playwrightEndpoint } from './domain/playwright-endpoint.js';
import type { CallOptions } from './domain/call-options.js';
import { SpeechCursor } from './domain/speech-cursor.js';
import { URL_ENV } from './domain/bridge-url.js';
import { OUTPUT_ENV } from './domain/output-format.js';
import type { BridgeStatus } from './domain/bridge-status.js';
import type { SessionList, StartedSession } from './domain/session.js';
import { CLIENT_NAME_ENV, libraryClientName } from './domain/client-name.js';
import type { FocusedWindow, InputResult, ScreenPoint } from './domain/native-input.js';
import type { SpeechEntry } from './domain/speech-entry.js';
import type { SpeechMatch } from './domain/text-match.js';

// The config file location is public too: tools and docs point users at it.
export { clientConfigFile } from './adapters/out/fs-config/paths.js';
export { CONFIG_PATH_ENV } from './domain/client-config.js';

/**
 * Warnings already printed: the config file is read again for every setting and client, and each
 * warning should print once.
 */
const warned = new Set<string>();

function warnOnce(message: string): void {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(`screenreader-speech-capture: ${message}`);
}

/**
 * The client's per-user settings, stored in the config file (docs/usage/client.md#bridge-url).
 * `SR_SPEECH_URL` and `SR_SPEECH_CLIENT_CONFIG` are read from `env` once, here.
 */
export function createClientConfig(env: NodeJS.ProcessEnv = process.env): ManageClientConfig {
  return new ClientConfigService({
    store: new FsClientConfigStore(clientConfigFile(undefined, env)),
    env: { url: env[URL_ENV], output: env[OUTPUT_ENV] },
    warn: warnOnce,
  });
}

/** Checks a dossier folder (docs/usage/dossiers.md#validate). Only the CLI uses it. */
export function createDossierValidator(): ValidateDossier {
  return new DossierService({ store: new FsDossierStore() });
}

/**
 * Key walks on `input`'s presses (docs/usage/client.md#walking-with-a-key). Only the Playwright
 * fixture uses it; not part of the library's API.
 */
export function createKeyWalks(input: Pick<NativeInput, 'recordKeys'>): KeyWalks {
  return new KeyWalkService({ input });
}

/**
 * A test's speech session and the focus before it, on `speech`
 * (docs/usage/client.md#playwright-fixture). Only the Playwright fixture uses it; not part of the
 * library's API.
 */
export function createTestSessions(
  speech: TestSessionServiceDeps['speech'],
  warn: (message: string) => void,
): TestSessions {
  return new TestSessionService({ speech, warn });
}

/**
 * The skills' run guard (docs/usage/agents.md#run-modes), on the files in the skills' folder
 * (`skills`, default from `env`). Only the CLI uses it.
 */
export function createRunGuard(
  env: NodeJS.ProcessEnv = process.env,
  skills: string = skillsDir(undefined, env),
): GuardRuns {
  return new RunGuardService({
    runs: new FsRunStore(skills),
    approvals: new FsApprovalStore(skills),
    dossiers: new FsDossierStore(),
  });
}

export interface SpeechCaptureClientOptions {
  /**
   * Bridge URL, for example `http://my-test-vm:5151`. Default: `SR_SPEECH_URL`, then the client
   * config file, then `http://localhost:5151` (docs/usage/client.md#bridge-url).
   */
  baseUrl?: string | undefined;
  /**
   * Where `SR_SPEECH_URL`, `SR_SPEECH_CLIENT_CONFIG` and `SR_SPEECH_CLIENT_NAME` are read.
   * Default `process.env`.
   */
  env?: NodeJS.ProcessEnv;
  /**
   * Names this client to the bridge, which warns when one client ends or replaces another one's
   * session (two clients sharing one screen reader). Default: `SR_SPEECH_CLIENT_NAME`, then
   * `<host> pid <process id>`.
   */
  clientName?: string | undefined;
}

/**
 * Talks to the bridge (docs/usage/client-api.md#library): `new SpeechCaptureClient()` uses the stored
 * bridge URL. The URL is resolved on the first request.
 *
 * Wraps the service instead of extending it, so the service's internals stay out of the public
 * type surface (docs/implementation/architecture.md).
 */
export class SpeechCaptureClient implements SpeechCapture, NativeInput, PlaywrightServer {
  readonly #service: SpeechCapture;
  readonly #input: NativeInput;
  readonly #resolveUrl: () => Promise<string>;

  constructor(options: SpeechCaptureClientOptions = {}) {
    const env = options.env ?? process.env;
    const config = createClientConfig(env);
    this.#resolveUrl = async () => (await config.get('url', { url: options.baseUrl })).value;
    const clock = new SystemClock();
    const api = new FetchBridgeApi({
      clock,
      baseUrl: this.#resolveUrl,
      clientName: libraryClientName(options.clientName, env[CLIENT_NAME_ENV], {
        host: hostname(),
        pid: process.pid,
      }),
    });
    const cursor = new SpeechCursor();
    this.#service = new SpeechCaptureService({ api, clock, cursor });
    this.#input = new NativeInputService({
      api,
      cursor,
      random: () => Math.random().toString(36).slice(2, 10),
    });
  }

  click(point: ScreenPoint, options?: ClickOptions): Promise<InputResult> {
    return this.#input.click(point, options);
  }

  pressKeys(keys: string | readonly string[], options?: PressKeysOptions): Promise<InputResult> {
    return this.#input.pressKeys(keys, options);
  }

  recordClick(
    point: ScreenPoint,
    options?: ClickOptions & InputRecordOptions,
  ): Promise<InputRecording> {
    return this.#input.recordClick(point, options);
  }

  recordKeys(
    keys: string | readonly string[],
    options?: PressKeysOptions & InputRecordOptions,
  ): Promise<InputRecording> {
    return this.#input.recordKeys(keys, options);
  }

  setFocus(page: FocusablePage, options?: SetFocusOptions): Promise<void> {
    return this.#input.setFocus(page, options);
  }

  focusWindow(geometry: unknown, options?: ClickOptions): Promise<WindowFocusClick> {
    return this.#input.focusWindow(geometry, options);
  }

  recordFocusWindow(
    geometry: unknown,
    options?: ClickOptions & InputRecordOptions,
  ): Promise<WindowFocusRecording> {
    return this.#input.recordFocusWindow(geometry, options);
  }

  bringToFront(page: FocusablePage, options?: CallOptions): Promise<FocusedWindow | null> {
    return this.#input.bringToFront(page, options);
  }

  focusMcpBrowser(options?: CallOptions): Promise<FocusedWindow> {
    return this.#input.focusMcpBrowser(options);
  }

  async playwrightEndpoint(): Promise<string> {
    return playwrightEndpoint(await this.#resolveUrl());
  }

  getSpeech(options?: GetSpeechOptions): Promise<SpeechEntry[]> {
    return this.#service.getSpeech(options);
  }

  getText(options?: GetTextOptions): Promise<string> {
    return this.#service.getText(options);
  }

  clear(options?: ClearOptions): Promise<void> {
    return this.#service.clear(options);
  }

  startSession(name: string, options?: StartSessionOptions): Promise<StartedSession> {
    return this.#service.startSession(name, options);
  }

  endSession(options?: EndSessionOptions): Promise<boolean> {
    return this.#service.endSession(options);
  }

  deleteSession(id: number, options?: CallOptions): Promise<void> {
    return this.#service.deleteSession(id, options);
  }

  sessions(options?: CallOptions): Promise<SessionList> {
    return this.#service.sessions(options);
  }

  mark(label: string, options?: MarkOptions): Promise<SpeechEntry> {
    return this.#service.mark(label, options);
  }

  findMarker(label: string, options?: FindMarkerOptions): Promise<SpeechEntry | undefined> {
    return this.#service.findMarker(label, options);
  }

  status(options?: CallOptions): Promise<BridgeStatus> {
    return this.#service.status(options);
  }

  waitForReady(options?: ReadyOptions): Promise<BridgeStatus> {
    return this.#service.waitForReady(options);
  }

  waitForOutput(match: SpeechMatch, options?: WaitOptions): Promise<SpeechEntry> {
    return this.#service.waitForOutput(match, options);
  }

  waitForSequence(matches: readonly SpeechMatch[], options?: WaitOptions): Promise<SpeechEntry[]> {
    return this.#service.waitForSequence(matches, options);
  }

  waitForSilence(options?: SilenceOptions): Promise<SilenceResult> {
    return this.#service.waitForSilence(options);
  }

  record<T>(fn: () => T | Promise<T>, options?: RecordOptions): Promise<Recording<T>> {
    return this.#service.record(fn, options);
  }

  onSpeech(listener: (entry: SpeechEntry) => void, options?: OnSpeechOptions): () => void {
    return this.#service.onSpeech(listener, options);
  }

  cursor(): number {
    return this.#service.cursor();
  }

  setCursor(seq: number): void {
    this.#service.setCursor(seq);
  }
}
