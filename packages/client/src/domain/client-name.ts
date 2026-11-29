import { API_LIMITS } from '@screenreader-speech-capture/shared';
import { ClientConfigError } from './errors.js';

/** Names the client to the bridge (docs/usage/client.md#client-name). */
export const CLIENT_NAME_ENV = 'SR_SPEECH_CLIENT_NAME';

/** The bridge's limit, with room for the ` pid <process id>` the Playwright fixture adds. */
const MAX_LENGTH = API_LIMITS.sessionLabelLength - 20;

/**
 * The client name a value of {@link CLIENT_NAME_ENV} gives, `undefined` if it is empty or unset.
 * Throws {@link ClientConfigError} for one that can't be sent as a header: `fetch` would report it
 * as an unreachable bridge.
 */
export function envClientName(raw: string | undefined): string | undefined {
  const name = raw?.trim();
  if (name === undefined || name === '') return undefined;
  if (name.length > MAX_LENGTH || !/^[\x20-\x7e]+$/.test(name)) {
    throw new ClientConfigError(
      `${CLIENT_NAME_ENV} must be at most ${MAX_LENGTH} printable ASCII characters, got ` +
        JSON.stringify(name.slice(0, 80)),
    );
  }
  return name;
}
