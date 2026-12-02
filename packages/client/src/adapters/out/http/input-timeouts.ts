import { API_LIMITS } from '@screenreader-speech-capture/shared';
import type { CaptureRequest } from '../../../application/ports/out/bridge-api.js';
import { REQUEST_TIMEOUT_MS } from './bridge-transport.js';

/**
 * How long input may wait in the bridge's queue behind other input, on top of the time it takes
 * itself. A client that gives up cancels what isn't sent (docs/usage/client-api.md#input-requests).
 */
const INPUT_QUEUE_MS = 15_000;

/** The timeout of an input request that takes `ownMs` on the bridge. */
export function inputTimeout(ownMs = 0): number {
  return REQUEST_TIMEOUT_MS + INPUT_QUEUE_MS + ownMs;
}

/**
 * A time from the caller as the bridge will use it. What the bridge refuses must not break the
 * timeout (`AbortSignal.timeout` takes no negative or fractional number): it answers the 400.
 */
function bounded(value: number | undefined, range: { default: number; max: number }): number {
  if (value === undefined || !Number.isFinite(value)) return range.default;
  return Math.min(Math.max(Math.ceil(value), 0), range.max);
}

/** The pauses of a key sequence. */
export function sequenceMs(request: {
  keys: string | readonly string[];
  delayMs?: number | undefined;
}): number {
  const { delayMs, maxKeys } = API_LIMITS.input;
  const chords = typeof request.keys === 'string' ? 1 : request.keys.length;
  const pauses = Math.min(Math.max(chords, 1), maxKeys) - 1;
  return pauses * bounded(request.delayMs, delayMs);
}

/**
 * A capture answers after the speech paused: up to `timeoutMs` after the input, and with
 * `settleMs` as long again before it (new speech keeps the bridge settling until then).
 */
export function captureMs(capture: CaptureRequest): number {
  const timeout = bounded(capture.timeoutMs, API_LIMITS.capture.timeoutMs);
  return ((capture.settleMs ?? 0) > 0 ? timeout : 0) + timeout;
}
