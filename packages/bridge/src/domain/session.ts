import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import { trimmedLabel } from './label.js';

/**
 * Groups the speech of one test or agent task (docs/usage/speech-capture.md#sessions). Only one
 * session is current at a time: the one without `endedAt` that was started last.
 */
export interface Session {
  /** Increasing, also across restarts: a run's first id is its start time. */
  readonly id: number;
  readonly name: string;
  /** Optional label that groups sessions, for example one per test run. */
  readonly run: string | null;
  /** Who started it (the `X-SR-Speech-Client` header), `null` if not sent. */
  readonly client: string | null;
  readonly startedAt: Date;
  /** `null` while the session is current. */
  readonly endedAt: Date | null;
  /**
   * The last `seq` given out before the session started: a read with `since: startSeq` starts at
   * its first entry.
   */
  readonly startSeq: number;
}

export type NewSession = Pick<Session, 'name' | 'run' | 'client' | 'startedAt'>;

/** What the buffer still holds of one session. */
export interface SessionStats {
  readonly firstSeq: number | null;
  readonly lastSeq: number | null;
  /** Entries of the session still in the buffer. */
  readonly entries: number;
  /** Markers with level `error` among them. */
  readonly errorMarkers: number;
}

export const EMPTY_SESSION_STATS: SessionStats = {
  firstSeq: null,
  lastSeq: null,
  entries: 0,
  errorMarkers: 0,
};

/** A session with what the buffer still holds of it, as listed and in the status. */
export interface SessionSummary extends Session {
  readonly firstSeq: number | null;
  readonly lastSeq: number | null;
  readonly entries: number;
  readonly errorMarkers: number;
}

/**
 * Which session a read is limited to: an `id`; `current`, the session current when the request
 * came; `none`, the entries recorded outside any session; or `active`, the current session, or
 * everything when none is current.
 */
export type SessionFilter = number | 'current' | 'active' | 'none';

export function summarize(session: Session, stats: SessionStats): SessionSummary {
  return {
    ...session,
    firstSeq: stats.firstSeq,
    lastSeq: stats.lastSeq,
    entries: stats.entries,
    errorMarkers: stats.errorMarkers,
  };
}

/** `name` (required) or `run` (optional), trimmed. `invalid` if empty or too long. */
export function sessionLabel(field: 'name' | 'run' | 'client', value: string): string {
  return trimmedLabel(field, value, API_LIMITS.sessionLabelLength);
}

/**
 * Whether `client` is not the one that started the session. Two clients share one screen reader, so
 * ending or replacing the other's session is worth a warning, but not refused
 * (docs/implementation/decisions.md#sessions-warn-instead-of-locking). `null` is an unknown client:
 * the same as another unknown one, as nothing tells them apart.
 */
export function isOfAnotherClient(
  session: Pick<Session, 'client'>,
  client: Session['client'],
): boolean {
  return session.client !== client;
}
