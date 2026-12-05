import type { CaptureEnd } from '../../../domain/capture-window.js';
import type { SpeechEntry } from '../../../domain/speech-entry.js';
import type { ClickRequest, PressKeysRequest, SentInput } from './send-native-input.js';

/**
 * How the speech an input causes is recorded
 * (docs/usage/native-input.md#capturing-the-speech-an-input-causes). Defaults and ranges:
 * `API_LIMITS.capture`.
 */
export interface CaptureOptions {
  /** The capture ends when nothing was spoken for this long. */
  quietForMs?: number | undefined;
  /** How long the first speech may take after the input. */
  firstWithinMs?: number | undefined;
  /** Longest capture, counted from the input. */
  timeoutMs?: number | undefined;
  /** Before the input, wait (at most `timeoutMs`) until nothing was spoken for this long. */
  settleMs?: number | undefined;
}

/**
 * Added to a click or key request to also record its speech. The request's `signal` ends the
 * capture too.
 */
export interface CaptureRequest {
  capture: CaptureOptions;
}

/**
 * What an input caused. Every status is a result, not a failure: the input was sent.
 * `silent`: speech came and paused. `no-speech`: none within `firstWithinMs`. `timeout`: speech
 * went on until `timeoutMs`.
 */
export interface InputCaptureResult extends SentInput {
  status: CaptureEnd;
  /** The newest `seq` right before the input: the capture holds the speech after it. */
  startSeq: number;
  /** Speech entries (no markers), oldest first, at most `API_LIMITS.capture.entries`. */
  entries: SpeechEntry[];
  /** How many later speech entries were left out. */
  omitted: number;
  /** Entries after `startSeq` were dropped from the full buffer. */
  truncated: boolean;
}

/**
 * Native input that also records the speech it causes. This happens on the bridge, where both the
 * speech and the input are: the start is read in the input queue right before the input, and
 * silence is timed from when the bridge received the speech. Rejects like `SendNativeInput`, with
 * `INVALID_REQUEST` for bad capture options, `SERVICE_UNAVAILABLE` on shutdown, or the signal's
 * reason when aborted.
 */
export interface CaptureInput {
  click(request: ClickRequest & CaptureRequest): Promise<InputCaptureResult>;
  pressKeys(request: PressKeysRequest & CaptureRequest): Promise<InputCaptureResult>;
}
