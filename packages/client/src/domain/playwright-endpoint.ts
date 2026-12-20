import { PLAYWRIGHT_PATH } from '@screenreader-speech-capture/shared/rules';

/**
 * The WebSocket URL of the bridge's Playwright server for a (normalized) bridge URL:
 * `http://vm:5151` -> `ws://vm:5151/playwright` (docs/usage/playwright-server.md).
 */
export function playwrightEndpoint(bridgeUrl: string): string {
  const url = new URL(bridgeUrl);
  const scheme = url.protocol === 'https:' ? 'wss:' : 'ws:';
  const base = url.pathname.replace(/\/+$/, '');
  return `${scheme}//${url.host}${base}${PLAYWRIGHT_PATH}`;
}

/** The part of Playwright's `connectOptions` the fixture sets. */
export interface PlaywrightConnectOptions {
  wsEndpoint: string;
  exposeNetwork?: string;
}

/**
 * The fixture's `connectOptions`: the bridge's Playwright server, plus `exposeNetwork` when set,
 * so the browser on the VM reaches hosts of the test machine
 * (docs/usage/playwright-server.md#reaching-the-app-under-test). An empty value counts as unset.
 */
export function playwrightConnectOptions(
  bridgeUrl: string,
  exposeNetwork: string | undefined,
): PlaywrightConnectOptions {
  const wsEndpoint = playwrightEndpoint(bridgeUrl);
  const expose = exposeNetwork?.trim();
  return expose ? { wsEndpoint, exposeNetwork: expose } : { wsEndpoint };
}
