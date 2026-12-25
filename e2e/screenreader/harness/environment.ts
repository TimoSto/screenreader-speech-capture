import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// The variables of the screen reader tests, from e2e/.env.local (a copy of .env.example) if there is
// one. A variable set in the shell wins: loadEnvFile doesn't overwrite.
const envFile = fileURLToPath(new URL('../../.env.local', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const DEFAULT_TEST_PORT = 5190;

/** `undefined` for a variable that is unset or empty. */
function variable(name: string): string | undefined {
  return process.env[name] || undefined;
}

function required(name: string): string {
  const value = variable(name);
  if (value === undefined) {
    throw new Error(`${name} is not set: set it in the shell or in e2e/.env.local (.env.example)`);
  }
  return value;
}

/** The bridge on the VM, which records the screen reader (`SR_SPEECH_URL`). */
export function recordingBridgeUrl(): string {
  return required('SR_SPEECH_URL');
}

/** Where the UI under test listens: `E2E_TEST_HOST` and `E2E_TEST_PORT`. */
export function testAddress(): { host: string; port: number } {
  const port = Number(variable('E2E_TEST_PORT') ?? DEFAULT_TEST_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('E2E_TEST_PORT is not a port number');
  }
  return { host: required('E2E_TEST_HOST'), port };
}

/** Whether to run the tests that may start a feedback loop on the VM (`E2E_EXPOSED_LOG=1`). */
export function exposedLogEnabled(): boolean {
  return variable('E2E_EXPOSED_LOG') === '1';
}

/** The browser the tests open on the VM (`E2E_CHANNEL`). */
export function browserChannel(): string {
  return variable('E2E_CHANNEL') ?? 'chrome';
}

/**
 * How long a page load has to be quiet before it is over (`PAGE_LOAD`). JAWS says its page summary
 * a second time about 3 s after the first, when it has built the page; a test that moves on after
 * 3 s of quiet can run before it, and JAWS then says the title instead of the element it moved to
 * (recorded on the VM). NVDA has no such second announcement.
 */
export function pageLoadQuietMs(): number {
  return variable('SR_SPEECH_SCREEN_READER')?.trim() === 'jaws' ? 4500 : 3000;
}
