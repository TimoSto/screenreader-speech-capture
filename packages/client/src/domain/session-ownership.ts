import type { Session, SessionList } from './session.js';

/** What became of a session a client started (docs/usage/speech-capture.md#sessions). */
export type SessionOwnership =
  /**
   * Still the client's: `end` is the current session, the one to end. It is the started one, or one
   * the same client started since.
   */
  | { state: 'own'; end: number }
  /** Another client's session is current, or none (`undefined`): nothing is the client's to end. */
  | { state: 'lost'; current: Session | undefined }
  /** The bridge restarted: the session and its speech are gone. */
  | { state: 'restarted' };

/** Decides from the sessions the bridge lists now. */
export function sessionOwnership(
  started: Session,
  { sessions, currentId }: SessionList,
): SessionOwnership {
  const listed = sessions.find((s) => s.id === started.id);
  // A session of the same id with another `startSeq` is not the one that was started.
  if (listed && listed.startSeq !== started.startSeq) return { state: 'restarted' };
  const current = sessions.find((s) => s.id === currentId);
  const own =
    current !== undefined &&
    (current.id === started.id || (started.client !== null && current.client === started.client));
  return own ? { state: 'own', end: current.id } : { state: 'lost', current };
}
