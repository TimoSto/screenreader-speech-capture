import { once } from 'node:events';
import net from 'node:net';
import {
  API_PREFIX,
  checkDto,
  StatusSchema,
  type StatusDto,
} from '@screenreader-speech-capture/shared';
import { recordingBridgeUrl, testAddress } from './environment.js';

/** Throws unless the UI under test can listen where it is configured to. */
async function checkTestAddress({ host, port }: ReturnType<typeof testAddress>): Promise<void> {
  const server = net.createServer().listen(port, host);
  try {
    await once(server, 'listening');
  } catch (cause) {
    throw new Error(
      `The UI under test can't listen on ${host}:${port}: check E2E_TEST_HOST and E2E_TEST_PORT`,
      { cause },
    );
  }
  server.close();
  await once(server, 'close');
}

async function readStatus(url: string): Promise<StatusDto> {
  // Relative to the URL's path, which a proxy in front of the bridge may add.
  const status = new URL(`.${API_PREFIX}/status`, `${url.replace(/\/*$/, '')}/`);
  let body: unknown;
  try {
    const response = await fetch(status, { signal: AbortSignal.timeout(5000) });
    body = await response.json();
  } catch (cause) {
    throw new Error(`No bridge answers at ${url} (SR_SPEECH_URL): is it running on the VM?`, {
      cause,
    });
  }
  const checked = checkDto(StatusSchema, body);
  if (!checked.ok) {
    throw new Error(`${status.href} is not a bridge's status: ${checked.field} ${checked.message}`);
  }
  return checked.value;
}

/**
 * Playwright's global setup: fails with the reason before any test starts a browser. Whether the VM
 * reaches this machine, and whether the screen reader speaks, only the tests themselves can tell.
 */
export default async function preflight(): Promise<void> {
  const url = recordingBridgeUrl();
  await checkTestAddress(testAddress());
  const { playwright, input, tcp } = await readStatus(url);
  if (playwright.state !== 'running') {
    throw new Error(
      `The Playwright server of ${url} is ${playwright.state}: the tests need its browser`,
    );
  }
  if (!input.native.available) {
    throw new Error(
      `${url} can't send keys to the screen reader: ${input.native.reason ?? 'no native input'}`,
    );
  }
  // No failure: the voice connects with its first words, which a test may be the one to cause.
  if (tcp.lastSpeechAt === null) {
    console.warn(
      `${url} has not heard the screen reader yet: if the tests hear nothing, start it and select ` +
        'the socket voice.',
    );
  }
}
