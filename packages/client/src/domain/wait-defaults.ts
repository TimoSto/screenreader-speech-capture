import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';

/** How long a wait for a match takes unless told otherwise, in ms: the same as the bridge's. */
export const MATCH_TIMEOUT_MS = API_LIMITS.wait.timeoutMs.default;

/** How long `waitForReady` waits unless told otherwise, in ms. */
export const READY_TIMEOUT_MS = 120_000;
