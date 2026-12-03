import { API_LIMITS, isTrimmedLabel } from '@screenreader-speech-capture/shared/rules';
import { invalidField } from './errors.js';

/**
 * A label as the API takes it: trimmed, not empty, at most `max` characters (`isTrimmedLabel`, the
 * rule the request schemas check too). `INVALID_REQUEST` naming `field` otherwise.
 */
export function trimmedLabel(field: string, value: string, max: number): string {
  if (isTrimmedLabel(value, max)) return value.trim();
  throw invalidField(
    field,
    value.trim() === '' ? 'must not be empty' : `must be at most ${max} characters`,
  );
}

/** A marker's text, which is also the label a marker is found by. */
export const markerLabel = (label: string): string =>
  trimmedLabel('label', label, API_LIMITS.markerLength);
