import type { Availability } from '../../../domain/availability.js';
import type { BridgeState } from '../../../domain/lifecycle-state.js';
import type { ConnectionInfo } from '../../../domain/capture-state.js';
import type { ServiceName, ServiceStatus } from '../../../domain/child-service.js';
import type { SessionSummary } from '../../../domain/session.js';
import type { BufferStats } from '../../../domain/speech-buffer.js';

export interface Status {
  bridge: {
    version: string;
    apiVersion: string;
    state: BridgeState;
    startedAt: Date;
  };
  tcp: {
    listening: boolean;
    host: string;
    port: number;
    encoding: string;
    connections: ConnectionInfo[];
    /** When the newest speech of this run arrived, `null` before the first. */
    lastSpeechAt: Date | null;
  };
  buffer: BufferStats;
  /** Each child service, by its name. The HTTP API reports them as top-level fields. */
  services: Readonly<Record<ServiceName, ServiceStatus>>;
  /** The current session, and how many sessions are listed (`GET /sessions`). */
  session: { current: SessionSummary | null; count: number };
  /** Native keys and clicks, and bringing windows to the front. */
  input: { native: Availability; focus: Availability };
}

export interface GetStatus {
  status(): Status;
}
