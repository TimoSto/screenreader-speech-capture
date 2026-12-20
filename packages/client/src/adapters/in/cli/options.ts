import type { parseArgs } from 'node:util';
import type { SpeechCapture } from '../../../application/ports/in/speech-capture.js';
import { DEFAULT_BRIDGE_URL, URL_ENV } from '../../../domain/bridge-url.js';
import type { SessionRef } from '../../../domain/session.js';

export const NAME = 'screenreader-speech-capture-client';

/** Invalid usage: printed with a hint to `--help`, exit code 3. */
export class UsageError extends Error {}

/** Every option; each command lists the ones it takes (`commands/`). */
export const OPTIONS = {
  url: { type: 'string' },
  json: { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h', default: false },
  version: { type: 'boolean', short: 'v', default: false },
  since: { type: 'string' },
  limit: { type: 'string' },
  timeout: { type: 'string' },
  'quiet-for': { type: 'string' },
  'first-within': { type: 'string' },
  settle: { type: 'string' },
  'include-markers': { type: 'boolean' },
  separator: { type: 'string' },
  regex: { type: 'boolean' },
  normalize: { type: 'boolean' },
  'wait-ready': { type: 'boolean' },
  run: { type: 'string' },
  session: { type: 'string' },
  all: { type: 'boolean' },
  outside: { type: 'boolean' },
  x: { type: 'string' },
  y: { type: 'string' },
  button: { type: 'string' },
  delay: { type: 'string' },
  max: { type: 'string' },
  until: { type: 'string' },
  words: { type: 'boolean' },
  expect: { type: 'string' },
  target: { type: 'string' },
  'no-mark': { type: 'boolean' },
  error: { type: 'boolean' },
  capture: { type: 'boolean' },
  script: { type: 'boolean' },
  geometry: { type: 'string' },
} as const;

export type Values = ReturnType<typeof parseArgs<{ options: typeof OPTIONS }>>['values'];
export type Option = keyof typeof OPTIONS;

/** Options every command takes, with their help rows. */
export const GLOBAL_OPTIONS: readonly { option: Option; flag: string; description: string }[] = [
  {
    option: 'url',
    flag: '--url <url>',
    description: `Bridge URL (env ${URL_ENV}, then the config file, default ${DEFAULT_BRIDGE_URL})`,
  },
  { option: 'json', flag: '--json', description: 'Machine-readable output' },
  { option: 'help', flag: '-h, --help', description: 'Show this help' },
  { option: 'version', flag: '-v, --version', description: 'Show the version' },
];

/** Throws unless every given option is global or in `allowed`. */
export function checkOptions(command: string, allowed: readonly Option[], values: Values): void {
  const all = new Set<string>([...GLOBAL_OPTIONS.map((g) => g.option), ...allowed]);
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined && !all.has(name)) {
      throw new UsageError(`"${command}" does not take --${name}.`);
    }
  }
}

/** `raw` as an integer >= `min` (digits only), or a usage error with `message`. */
export function intArg(raw: string, min: number, message: string): number {
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min) {
    throw new UsageError(message);
  }
  return value;
}

/** An integer option >= `min`, `undefined` if not given. */
export function optionalInt(values: Values, name: Option, min: number): number | undefined {
  const raw = values[name];
  if (raw === undefined) return undefined;
  const message = `--${name} must be an integer >= ${min}, got "${String(raw)}".`;
  if (typeof raw !== 'string') throw new UsageError(message);
  return intArg(raw, min, message);
}

type Args<N extends number, T extends string[] = []> = T['length'] extends N
  ? T
  : Args<N, [...T, string]>;

/** The positional arguments, if there are exactly `count`; otherwise a usage error. */
export function expectArgs<N extends 0 | 1 | 2>(args: string[], count: N, usage: string): Args<N> {
  if (args.length !== count) throw new UsageError(`Usage: ${NAME} ${usage}`);
  return args as Args<N>;
}

/** `--session <id|current>`, the same for the reads and `clear`. */
export function sessionOption(values: Values): SessionRef | undefined {
  const raw = values.session;
  if (raw === undefined || raw === 'current') return raw;
  return intArg(raw, 1, `--session must be a session id (>= 1) or current, got "${raw}".`);
}

/** Pins the CLI to one session (docs/usage/client-cli.md#pinning-a-session). */
export const SESSION_ENV = 'SR_SPEECH_SESSION';

/** The session id {@link SESSION_ENV} holds, `undefined` if it is empty or unset. */
export function pinnedSession(raw: string | undefined): number | undefined {
  if (raw === undefined || raw === '') return undefined;
  return intArg(raw, 1, `${SESSION_ENV} must be a session id (>= 1), got "${raw}".`);
}

/**
 * The session `speech`, `text` and `wait` read: `--session <id|current>`, nothing with `--all`,
 * otherwise the `pinned` one, otherwise `active`: the current session, or the whole buffer when
 * none is current, resolved by the bridge in the same request. An explicit `--session
 * current` stays `'current'`: with none current that is the bridge's `NOT_FOUND`. `pinned` is
 * only checked when it is the one that counts.
 */
export function scope(values: Values, pinned?: string): SessionRef | undefined {
  const session = sessionOption(values);
  if (values.all && session !== undefined) throw new UsageError('Use either --session or --all.');
  if (session !== undefined) return session;
  return values.all ? undefined : (pinnedSession(pinned) ?? 'active');
}

/** A required integer option, may be negative (a screen left of the primary one): `--x=-5`. */
export function requiredSignedInt(values: Values, name: Option, usage: string): number {
  const raw = values[name];
  if (typeof raw !== 'string') throw new UsageError(`Usage: ${NAME} ${usage}`);
  if (!/^-?\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
    throw new UsageError(`--${name} must be an integer, got "${raw}".`);
  }
  return Number(raw);
}

/** The prefix of a `--since` that names a marker instead of a `seq`. */
const MARK_PREFIX = 'mark:';

/** `--since`: a `seq`, or the label of a marker (`mark:<label>`) to resolve on the bridge. */
export type Since = number | { label: string };

/**
 * `--since <seq>` or `--since mark:<label>`, checked before anything is sent: `undefined` if not
 * given. The seq may start with `#`, as the text output prints it (`#4712 [marker] step-2`).
 */
export function sinceOption(values: Values): Since | undefined {
  const raw = values.since;
  if (raw?.startsWith('#')) {
    return intArg(raw.slice(1), 0, `--since must be an integer >= 0, got "${raw}".`);
  }
  if (raw === undefined || !raw.startsWith(MARK_PREFIX)) return optionalInt(values, 'since', 0);
  const label = raw.slice(MARK_PREFIX.length).trim();
  if (label === '') throw new UsageError('--since mark:<label> needs the label of a marker.');
  return { label };
}

/**
 * The `seq` a `--since` stands for: a `mark:<label>` is the newest marker with that label in the
 * command's scope (`session`; all entries without one). None there is a usage error, as for a
 * label that was never marked.
 */
export async function resolveSince(
  since: Since | undefined,
  speech: SpeechCapture,
  session: SessionRef | undefined,
): Promise<number | undefined> {
  if (since === undefined || typeof since === 'number') return since;
  const marker = await speech.findMarker(since.label, { session });
  if (marker) return marker.seq;
  const where =
    session === undefined
      ? 'the buffer'
      : session === 'current'
        ? 'the current session'
        : session === 'active'
          ? 'the current session (or the buffer, without one)'
          : `session ${session}`;
  throw new UsageError(
    `No marker "${since.label}" in ${where} (or it was dropped from the buffer). ` +
      `Set it first with: ${NAME} mark "${since.label}"`,
  );
}

/** The value of `--<name>` if it is one of `allowed`; `undefined` without the option. */
export function choice<T extends string>(
  name: string,
  value: string | undefined,
  allowed: readonly T[],
): T | undefined {
  const found = allowed.find((one) => one === value);
  if (value !== undefined && found === undefined) {
    const list =
      allowed.length === 1 ? allowed[0] : `${allowed.slice(0, -1).join(', ')} or ${allowed.at(-1)}`;
    throw new UsageError(`--${name} must be ${list}, got "${value}".`);
  }
  return found;
}
