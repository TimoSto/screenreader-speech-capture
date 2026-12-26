import { API_LIMITS } from '@screenreader-speech-capture/shared';
import type { CaptureRequest } from '../../../application/ports/out/bridge-api.js';
import { REQUEST_TIMEOUT_MS } from './bridge-transport.js';

/**
 * How long input may wait in the bridge's queue behind other input, on top of the time it takes
 * itself. A client that gives up cancels what isn't sent (docs/usage/client-api.md#input-requests).
 */
const INPUT_QUEUE_MS = 15_000;

/**
 * How long one chord may take on the bridge. With modifiers it takes over 300 ms, because the bridge
 * holds and releases them slowly (docs/implementation/decisions.md#modifiers-are-held-for-250-ms).
 */
const CHORD_MS = 500;

/** The timeout of an input request that takes `ownMs` on the bridge. */
export function inputTimeout(ownMs = 0): number {
  return REQUEST_TIMEOUT_MS + INPUT_QUEUE_MS + ownMs;
}

/**
 * A time from the caller, limited to what the bridge accepts. A value the bridge refuses must still
 * give a valid timeout (`AbortSignal.timeout` takes no negative or fractional number), so that the
 * bridge can answer with its 400.
 */
function bounded(value: number | undefined, range: { default: number; max: number }): number {
  if (value === undefined || !Number.isFinite(value)) return range.default;
  return Math.min(Math.max(Math.ceil(value), 0), range.max);
}

/** How long a key sequence can take: its chords and the pauses between them, in ms. */
export function sequenceMs(request: {
  keys: string | readonly string[];
  delayMs?: number | undefined;
}): number {
  const { delayMs, maxKeys } = API_LIMITS.input;
  const chords = typeof request.keys === 'string' ? 1 : request.keys.length;
  const sent = Math.min(Math.max(chords, 1), maxKeys);
  return sent * CHORD_MS + (sent - 1) * bounded(request.delayMs, delayMs);
}

/**
 * How long a capture can take: it answers once the speech paused, at most `timeoutMs` after the
 * input. With `settleMs` it may wait as long again before the input (new speech keeps the bridge
 * settling until then).
 */
export function captureMs(capture: CaptureRequest): number {
  const timeout = bounded(capture.timeoutMs, API_LIMITS.capture.timeoutMs);
  return ((capture.settleMs ?? 0) > 0 ? timeout : 0) + timeout;
}
