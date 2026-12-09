import type { GetStatus } from './get-status.js';
import type { ManageSessions } from './manage-sessions.js';
import type { ManageSpeech } from './manage-speech.js';

/**
 * What a started bridge lets its driver say in the `[bridge]` log. Only what the driver needs, so
 * the in-port names no out-port; the out-port `Logger` satisfies it.
 */
export interface BridgeNotices {
  warn(message: string): void;
  error(message: string): void;
}

/**
 * A started bridge, as the CLI and the tests see it. Only the composition root builds one
 * (docs/implementation/architecture.md); apart from the bound ports it hands out the use cases.
 */
export interface Bridge {
  readonly tcpPort: number;
  readonly httpPort: number;
  readonly speech: ManageSpeech;
  readonly sessions: ManageSessions;
  /** The status as `GET /api/v1/status` reports it; still readable after `stop()`. */
  readonly status: GetStatus;
  /** The `[bridge]` log, for lifecycle messages from outside (signals, crashes). */
  readonly log: BridgeNotices;
  /**
   * Stops the bridge (docs/usage/operations.md#shutdown). `reason`, for example the signal, goes
   * into the log. Calling it again returns the same shutdown.
   */
  stop(reason?: string): Promise<void>;
}
