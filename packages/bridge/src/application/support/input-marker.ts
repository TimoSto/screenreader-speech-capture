import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import type { SpeechLog } from '../../domain/speech-log.js';
import type { Clock } from '../ports/out/clock.js';

/**
 * The marker the bridge puts into the speech log for input it sends or a window it focuses
 * (docs/usage/native-input.md#markers-in-the-speech-log). A label too long for a marker is cut.
 */
export function addInputMarker(
  log: Pick<SpeechLog, 'addMarker'>,
  clock: Pick<Clock, 'now'>,
  label: string,
): void {
  log.addMarker(label.slice(0, API_LIMITS.markerLength), clock.now());
}
