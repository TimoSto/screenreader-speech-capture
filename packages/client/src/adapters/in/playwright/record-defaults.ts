import type { InputRecordOptions } from '../../../application/ports/in/native-input.js';

/**
 * The fixture option `speechCaptureRecordDefaults` (docs/usage/client.md#default-timings): the
 * times of a recording, without the per-call `signal`.
 */
export type RecordDefaults = Omit<InputRecordOptions, 'signal'>;

/**
 * The options of the fixture's `recordKeys` and `recordClick` (so also of the walks' presses):
 * `defaults` where the call gives no value of its own (`undefined` counts as none).
 */
export function withRecordDefaults<O extends InputRecordOptions>(
  options: O,
  defaults: RecordDefaults,
): O {
  const filled: RecordDefaults = {};
  for (const name of Object.keys(defaults) as (keyof RecordDefaults)[]) {
    if (options[name] === undefined && defaults[name] !== undefined) filled[name] = defaults[name];
  }
  return { ...options, ...filled };
}
