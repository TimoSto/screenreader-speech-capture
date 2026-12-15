import type { Availability } from '../../domain/availability.js';
import { AppError } from '../../domain/errors.js';

/**
 * Rejects a request for a machine feature that is off, before anything is queued or waited for.
 * `problem` says what can't be done; the adapter's reason follows it.
 */
export function requireAvailable(availability: Availability, problem: string): void {
  if (availability.available) return;
  throw new AppError('input-disabled', `${problem}: ${availability.reason}`);
}
