import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';

const { quietForMs, firstWithinMs, timeoutMs } = API_LIMITS.capture;

/**
 * How long a recording or a wait for silence takes unless told otherwise, in ms: the same for the
 * client's `record()` as for the bridge's capture of native input.
 */
export const CAPTURE_DEFAULTS = {
  quietFor: quietForMs.default,
  firstWithin: firstWithinMs.default,
  timeout: timeoutMs.default,
} as const;
