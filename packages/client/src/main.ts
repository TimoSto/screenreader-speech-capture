// Composition root: the only place that knows the driven adapters. `playwright.ts` and
// `bin/cli.ts` are the other entry points; they wire their driving adapter to what this exports
// (docs/implementation/architecture.md#client-hexagonal).
import { hostname } from 'node:os';
import {
  SpeechCaptureFacade,
  type SpeechCaptureFacadeDeps,
} from './adapters/in/library/speech-capture-facade.js';
import { SystemClock } from './adapters/out/clock/system-clock.js';
import { FsClientConfigStore } from './adapters/out/fs-config/fs-client-config-store.js';
import { clientConfigFile } from './adapters/out/fs-config/paths.js';
import { FetchBridgeApi } from './adapters/out/http/fetch-bridge-api.js';
import type { KeyWalks } from './application/ports/in/key-walks.js';
import type { TestSessions } from './application/ports/in/test-sessions.js';
import type { ManageClientConfig } from './application/ports/in/manage-client-config.js';
import type { NativeInput } from './application/ports/in/native-input.js';
import { ClientConfigService } from './application/services/client-config-service.js';
import { KeyWalkService } from './application/services/key-walk-service.js';
import {
  TestSessionService,
  type TestSessionServiceDeps,
} from './application/services/test-session-service.js';
import { NativeInputService } from './application/services/native-input-service.js';
import { SpeechCaptureService } from './application/services/speech-capture-service.js';
import { SpeechCursor } from './domain/speech-cursor.js';
import { URL_ENV } from './domain/bridge-url.js';
import { OUTPUT_ENV } from './domain/output-format.js';
import { CLIENT_NAME_ENV, libraryClientName } from './domain/client-name.js';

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
  warn(message);
}

/** A warning of this package on the console. Not part of the library's API. */
export function warn(message: string): void {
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

/**
 * Key walks on `input`'s presses (docs/usage/client.md#walking-with-a-key). The Playwright
 * fixture and the CLI's `walk` use it; not part of the library's API.
 */
export function createKeyWalks(input: Pick<NativeInput, 'recordKeys'>): KeyWalks {
  return new KeyWalkService({ input, clock: new SystemClock() });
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
  return new TestSessionService({ speech, clock: new SystemClock(), warn });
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
   * `<host> pid <process id>`. At most 1000 printable Latin-1 characters: the constructor throws a
   * `ClientConfigError` for anything else.
   */
  clientName?: string | undefined;
}

/** The services behind a `SpeechCaptureClient`. */
function connect(options: SpeechCaptureClientOptions): SpeechCaptureFacadeDeps {
  const env = options.env ?? process.env;
  const config = createClientConfig(env);
  const bridgeUrl = async () => (await config.get('url', { url: options.baseUrl })).value;
  const clock = new SystemClock();
  const api = new FetchBridgeApi({
    clock,
    baseUrl: bridgeUrl,
    clientName: libraryClientName(options.clientName, env[CLIENT_NAME_ENV], {
      host: hostname(),
      pid: process.pid,
    }),
  });
  const cursor = new SpeechCursor();
  const speech = new SpeechCaptureService({
    api,
    clock,
    cursor,
    // Not `warnOnce`: every subscription that dies or has a failing callback says so.
    warn,
  });
  const input = new NativeInputService({
    api,
    cursor,
    random: () => Math.random().toString(36).slice(2, 10),
  });
  return { speech, input, bridgeUrl };
}

/**
 * Talks to the bridge (docs/usage/client-api.md#library): `new SpeechCaptureClient()` uses the stored
 * bridge URL. The URL is resolved on the first request.
 */
export class SpeechCaptureClient extends SpeechCaptureFacade {
  constructor(options: SpeechCaptureClientOptions = {}) {
    super(connect(options));
  }
}
