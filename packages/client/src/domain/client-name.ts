import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import { ClientConfigError } from './errors.js';

/** Names the client to the bridge (docs/usage/client-api.md#client-name). */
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

// The names a client goes by (docs/usage/client-api.md#client-name). Each throws like
// {@link envClientName} when it reads an invalid value from the environment.

/** The process a name stands for. */
export interface ClientProcess {
  host: string;
  pid: number;
}

/**
 * The library's client name: the given one, else the environment's, else one made from this
 * process.
 */
export function libraryClientName(
  given: string | undefined,
  env: string | undefined,
  { host, pid }: ClientProcess,
): string {
  return given ?? envClientName(env) ?? `${host} pid ${pid}`;
}

/**
 * The CLI's client name: the environment's, else one per host, so that `session start` and `session
 * end`, two processes of the same user, count as one client.
 */
export function cliClientName(env: string | undefined, host: string): string {
  return envClientName(env) ?? `${host} cli`;
}

/**
 * The Playwright fixture's client name. A name from the environment still gets the pid added, so
 * workers can be told apart.
 */
export function fixtureClientName(env: string | undefined, process: ClientProcess): string {
  const name = envClientName(env);
  return name === undefined
    ? libraryClientName(undefined, undefined, process)
    : `${name} pid ${process.pid}`;
}
