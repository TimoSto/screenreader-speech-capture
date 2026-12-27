import type { Setting } from './config-value.js';
import { ClientConfigError } from './errors.js';

/** Bridge URL used when nothing else is configured. */
export const DEFAULT_BRIDGE_URL = 'http://localhost:5151';

/** Environment variable with the bridge URL. */
export const URL_ENV = 'SR_SPEECH_URL';

/**
 * Checks a bridge URL and returns it normalised: only `http:` / `https:`, no trailing slash, so
 * API paths can be appended directly. `fetch` refuses a URL with credentials, so they are refused
 * here, and no error repeats an input that may contain some.
 */
export function normalizeBridgeUrl(input: string, origin = 'URL'): string {
  // By `@`, not by the parsed URL: `user:secret@vm:5151` parses as one with the protocol `user:`.
  const shown = input.includes('@') ? origin : `${origin} "${input}"`;
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    // Without a `cause`: the parser's error holds the input.
    throw new ClientConfigError(`${shown} is not a valid URL (e.g. http://my-vm:5151)`);
  }
  if (url.username !== '' || url.password !== '') {
    throw new ClientConfigError(`${origin} must not contain a user name or password`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ClientConfigError(`${shown} must start with http:// or https://`);
  }
  if (url.search !== '' || url.hash !== '') {
    throw new ClientConfigError(`${shown} must not contain a query or fragment`);
  }
  return url.href.replace(/\/+$/, '');
}

/** The bridge URL as a client setting (docs/usage/client.md#bridge-url). */
export const URL_SETTING: Setting = {
  env: URL_ENV,
  default: DEFAULT_BRIDGE_URL,
  normalize: normalizeBridgeUrl,
};
