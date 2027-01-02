import type { SessionSummary } from '../../../domain/session.js';

export interface StartSessionOptions {
  name: string;
  run?: string | null | undefined;
  /** Who starts it, for telling clients apart. `null` or missing: unknown. */
  client?: string | null | undefined;
  /** `false`: only start if no session is current. Missing: end the current one. */
  replace?: boolean | undefined;
}

export interface EndSessionOptions {
  /** Who ends it, for telling clients apart. `null` or missing: unknown. */
  client?: string | null | undefined;
  /** Only end the session with this id, and only while it is the current one. */
  id?: number | undefined;
}

export interface StartedSession {
  session: SessionSummary;
  /**
   * The session this start ended, if another client had started it (by `client`): two clients
   * share one screen reader. `null` if none was current or it was the same client's.
   */
  replaced: SessionSummary | null;
}

export interface SessionList {
  /** The current session and the ended ones with entries in the buffer, newest first. */
  sessions: SessionSummary[];
  currentId: number | null;
  /** Entries in the buffer that were recorded outside any session. */
  outsideEntries: number;
}

/** Sessions group the speech of one test or agent task (docs/usage/speech-capture.md#sessions). */
export interface ManageSessions {
  /**
   * Ends the current session, if any, and starts a new current one. Throws
   * `invalid` for an empty or too long `name`, `run` or `client`. Never refuses because
   * another client's session is current: that is logged as a warning and returned as `replaced`.
   * With `replace: false` it throws `session-running` instead while any session is current.
   */
  start(options: StartSessionOptions): StartedSession;
  /**
   * Ends the current session and returns it, `null` if there was nothing to end: no session is
   * current, or, with an `id`, another one is. Throws `not-found` for an id this run never gave
   * out, and `invalid` for an empty or too long `client`. Ending another client's session
   * is logged as a warning.
   */
  end(options?: EndSessionOptions): SessionSummary | null;
  /**
   * Deletes an ended session and its speech. Throws `invalid` for the current
   * session, `not-found` for an id this run never gave out. Publishes no event.
   */
  delete(id: number): void;
  list(): SessionList;
}
