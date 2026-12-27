import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import { ClientConfigError } from './errors.js';

/** Names the client to the bridge (docs/usage/client-api.md#client-name). */
export const CLIENT_NAME_ENV = 'SR_SPEECH_CLIENT_NAME';

/** The bridge's limit, with room for the ` pid <process id>` the Playwright fixture adds. */
const ENV_MAX_LENGTH = API_LIMITS.sessionLabelLength - 20;

/**
 * `raw` trimmed, `undefined` if it is blank or unset. Throws {@link ClientConfigError} for a name
 * that can't be sent as a header: `fetch` would report it as an unreachable bridge.
 */
function checkedName(
  raw: string | undefined,
  origin: string,
  maxLength: number,
): string | undefined {
  const name = raw?.trim();
  if (name === undefined || name === '') return undefined;
  if (name.length > maxLength || !/^[\x20-\x7e\xa0-\xff]+$/.test(name)) {
    throw new ClientConfigError(
      `${origin} must be at most ${maxLength} printable Latin-1 characters, got ` +
        JSON.stringify(name.slice(0, 80)),
    );
  }
  return name;
}

/**
 * The host name with what a header can't take escaped (`\u{141}`). Not replaced by one character:
 * two hosts would share a name, and the bridge couldn't tell their clients apart.
 */
function headerSafe(host: string): string {
  return host.replace(
    /[^\x20-\x7e\xa0-\xff]/gu,
    (char) => `\\u{${char.codePointAt(0)!.toString(16)}}`,
  );
}

/**
 * The client name a value of {@link CLIENT_NAME_ENV} gives, `undefined` if it is empty or unset.
 * Throws {@link ClientConfigError} for one that can't be sent as a header.
 */
export function envClientName(raw: string | undefined): string | undefined {
  return checkedName(raw, CLIENT_NAME_ENV, ENV_MAX_LENGTH);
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
 * process. The given one may be as long as the bridge allows: the fixture passes a name that already
 * has the pid added. Throws {@link ClientConfigError} if it can't be sent as a header.
 */
export function libraryClientName(
  given: string | undefined,
  env: string | undefined,
  { host, pid }: ClientProcess,
): string {
  return (
    checkedName(given, 'clientName', API_LIMITS.sessionLabelLength) ??
    envClientName(env) ??
    `${headerSafe(host)} pid ${pid}`
  );
}

/**
 * The CLI's client name: the environment's, else one per host, so that `session start` and `session
 * end`, two processes of the same user, count as one client.
 */
export function cliClientName(env: string | undefined, host: string): string {
  return envClientName(env) ?? `${headerSafe(host)} cli`;
}

/**
 * The Playwright fixture's client name. A name from the environment still gets the pid added, so
 * workers can be told apart.
 */
export function fixtureClientName(env: string | undefined, client: ClientProcess): string {
  const name = envClientName(env);
  return name === undefined
    ? libraryClientName(undefined, undefined, client)
    : `${name} pid ${client.pid}`;
}
