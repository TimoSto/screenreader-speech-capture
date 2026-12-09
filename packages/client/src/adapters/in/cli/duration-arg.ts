import { UsageError, type Option, type Values } from './options.js';

// The times the CLI takes (docs/usage/client-cli.md#times): `500ms`, `30s`, `10m`, `1h`, or a bare
// number of milliseconds. The library and the bridge take milliseconds only.

/** Milliseconds per unit. */
const UNITS = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 } as const;

/** The format, for help texts and error messages. */
export const TIME_FORMAT = '500ms, 30s, 10m, 1h; a bare number is ms';

/** The options that take a time. */
export const TIME_OPTIONS = [
  'timeout',
  'quiet-for',
  'first-within',
  'settle',
  'delay',
] as const satisfies readonly Option[];

/**
 * `raw` in milliseconds, at least `min`: a whole number with an optional unit. Anything else
 * (another unit, a fraction, `1m30s`, a time beyond a safe integer of ms) is a usage error. The
 * clock waits as long as it takes, so there is no other upper limit here; the bridge checks its own.
 */
export function durationArg(raw: string, min: number, name: string): number {
  const match = /^(\d+)(ms|s|m|h)?$/.exec(raw);
  const ms = match ? Number(match[1]) * UNITS[(match[2] ?? 'ms') as keyof typeof UNITS] : NaN;
  if (!Number.isSafeInteger(ms) || ms < min) {
    throw new UsageError(`--${name} must be a time >= ${min}ms (${TIME_FORMAT}), got "${raw}".`);
  }
  return ms;
}

/** A time option in milliseconds, `undefined` if not given. */
export function optionalDuration(
  values: Values,
  name: (typeof TIME_OPTIONS)[number],
  min: number,
): number | undefined {
  const raw = values[name];
  return raw === undefined ? undefined : durationArg(raw, min, name);
}
