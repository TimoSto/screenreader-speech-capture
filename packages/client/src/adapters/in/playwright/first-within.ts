import type { InputRecordOptions } from '../../../application/ports/in/native-input.js';

/**
 * The options of the fixture's `recordKeys` and `recordClick` (docs/usage/client.md#fixture-options):
 * `speechCaptureFirstWithin` where the call gives no `firstWithin` of its own. Without that option,
 * the bridge's default applies.
 */
export function withFirstWithin<O extends InputRecordOptions>(
  options: O,
  firstWithin: number | undefined,
): O {
  if (firstWithin === undefined || options.firstWithin !== undefined) return options;
  return { ...options, firstWithin };
}
