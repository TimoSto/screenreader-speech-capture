import type { InputRecordOptions } from '../../../application/ports/in/native-input.js';
import type { ScreenReaderName } from './screen-reader-keys.js';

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

/**
 * The times of a page load (`gotoAndListen`, `recordNavigation`;
 * docs/usage/client.md#recording-a-page-load): the screen reader starts later than after a key and
 * reads the whole page, with pauses. JAWS says its page summary again up to 3.1 s after the first
 * (docs/usage/nvda-and-jaws.md#after-a-page-loads), so its pause has to be longer than that.
 */
export function pageLoadTimes(screenReader: ScreenReaderName): RecordDefaults {
  return {
    firstWithin: 5000,
    quietFor: screenReader === 'jaws' ? 4500 : 3000,
    timeout: 45_000,
  };
}
