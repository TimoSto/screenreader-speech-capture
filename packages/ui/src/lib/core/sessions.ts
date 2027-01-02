import type {
  SessionDto,
  SessionListDto,
  StartSessionResponseDto,
} from '@screenreader-speech-capture/shared';

/** The sessions list, with the bridge's clock when it was read. */
export interface SessionsState extends SessionListDto {
  /**
   * Epoch ms on the bridge's machine. `startedAt` and `receivedAt` are from that clock, and the
   * browser's can differ from it.
   */
  now: number;
}

/** Where the sessions come from and go to (the HTTP adapter asks the BFF, which asks the bridge). */
export interface SessionsApi {
  list(): Promise<SessionsState>;
  /** Starts a session. Rejects while another one is current, which goes on. */
  start(name: string, run: string | null): Promise<StartSessionResponseDto>;
  /** Ends the session `id`; does nothing if it is not the current one. */
  end(id: number): Promise<void>;
  /** Deletes an ended session and its speech. Rejects with the bridge's message. */
  delete(id: number): Promise<void>;
}

/** `4 s`, `3 min 12 s`, `1 h 05 min`. Never negative (the bridge's clock may run ahead). */
export function formatDuration(milliseconds: number): string {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours} h ${String(minutes).padStart(2, '0')} min`;
  if (minutes > 0) return `${minutes} min ${seconds} s`;
  return `${seconds} s`;
}

export type SessionMeta = {
  /** `#7` */
  id: string;
  run: string | null;
  duration: string;
  /** `4 entries`, `1 entry` */
  entries: string;
  /** It holds an error marker (a failed test). */
  failed: boolean;
  /** The visible line in full, for the tooltip: the row cuts the run and the id off. */
  line: string;
  /**
   * The facts as a sentence, for the screen reader. A live session's leaves out the duration and
   * the entries: it is part of the row's name, which a screen reader reads again whenever it
   * changes under the focus.
   */
  spoken: string;
};

/** What a row shows under the name. `now` (epoch ms) is the end of a session that is still live. */
export function describeSession(session: SessionDto, now: number): SessionMeta {
  const end = session.endedAt === null ? now : Date.parse(session.endedAt);
  const duration = formatDuration(end - Date.parse(session.startedAt));
  const live = session.endedAt === null;
  const entries = `${session.entries} ${session.entries === 1 ? 'entry' : 'entries'}`;
  // A bridge before API 1.37 doesn't count them.
  const failed = (session.errorMarkers ?? 0) > 0;
  const parts = [
    live ? 'live' : null,
    failed ? 'failed' : null,
    session.run === null ? null : `run ${session.run}`,
    // Both change while the session is live: reading them would add speech, and speech adds entries.
    live ? null : duration,
    live ? null : entries,
    // Last: the number is long (it starts at the bridge's start time) and says the least.
    `Session ${session.id}`,
  ];
  const number = `#${session.id}`;
  // In the order the row shows them.
  const line = [failed ? 'failed' : null, session.run, duration, entries, number];
  return {
    id: number,
    run: session.run,
    duration,
    entries,
    failed,
    line: line.filter((part) => part !== null).join(' · '),
    spoken: parts.filter((part) => part !== null).join(', '),
  };
}

/** What the log shows: a session by id, or `'none'` for the speech outside any session. */
export type SessionScope = number | 'none';

/** The URL value that selects the speech outside any session (the bridge's `session=none`). */
export const OUTSIDE_SESSIONS = 'none';

/** A session id as the bridge hands them out: a positive whole number, in decimal, no leading zero. */
const SESSION_ID = /^[1-9]\d*$/;

/** A session id (`'7'`) or `none`, as a URL spells it; `null` for anything else. */
export function parseScope(value: string): SessionScope | null {
  if (value === OUTSIDE_SESSIONS) return OUTSIDE_SESSIONS;
  if (!SESSION_ID.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

/**
 * The scope a pane shows: `none` if the URL asks for it, the session named in the URL if it still
 * exists, otherwise the current one (following), otherwise the speech outside any session.
 */
export function selectedScope(
  requested: string | null,
  sessions: SessionDto[],
  currentId: number | null,
): SessionScope {
  const scope = requested === null ? null : parseScope(requested);
  if (scope === OUTSIDE_SESSIONS) return OUTSIDE_SESSIONS;
  if (scope !== null && sessions.some((session) => session.id === scope)) return scope;
  return currentId ?? OUTSIDE_SESSIONS;
}

/** Whether the buffer holds any speech: in a session, or outside any. */
export function hasSpeech(sessions: SessionDto[], outsideEntries: number): boolean {
  return outsideEntries > 0 || sessions.some((session) => session.entries > 0);
}

/**
 * The session to show once `deletedId` is gone: the next older one, else the next newer one
 * (`sessions` is newest first), else `null`, which the page resolves to the current session or the
 * speech outside any session (`selectedScope`).
 */
export function scopeAfterDelete(deletedId: number, sessions: SessionDto[]): number | null {
  const at = sessions.findIndex((session) => session.id === deletedId);
  if (at === -1) return null;
  return (sessions[at + 1] ?? sessions[at - 1])?.id ?? null;
}
