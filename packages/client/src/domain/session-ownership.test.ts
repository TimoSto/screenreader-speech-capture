import { describe, expect, it } from 'vitest';
import { sessionOwnership } from './session-ownership.js';
import type { Session } from './session.js';

const session = (id: number, client: string | null, startSeq = id * 10): Session => ({
  id,
  name: `session ${id}`,
  run: null,
  client,
  startedAt: '2026-11-12T09:00:00.000Z',
  endedAt: null,
  startSeq,
  firstSeq: null,
  lastSeq: null,
  entries: 0,
  errorMarkers: 0,
});

const started = session(1, 'worker');
const list = (currentId: number | null, ...sessions: Session[]) => ({ sessions, currentId });

describe('sessionOwnership', () => {
  it('is own while the started session is current', () => {
    expect(sessionOwnership(started, list(1, started))).toEqual({ state: 'own', end: 1 });
  });

  it('stays own with a session the same client started since: that one is to end', () => {
    const next = session(2, 'worker');
    expect(sessionOwnership(started, list(2, next, started))).toEqual({ state: 'own', end: 2 });
  });

  it("is lost to another client's session", () => {
    const theirs = session(2, 'agent');
    expect(sessionOwnership(started, list(2, theirs, started))).toEqual({
      state: 'lost',
      current: theirs,
    });
  });

  it("doesn't take two unnamed clients for the same one", () => {
    const unnamed = session(1, null);
    const other = session(2, null);
    expect(sessionOwnership(unnamed, list(2, other, unnamed))).toMatchObject({ state: 'lost' });
  });

  it('is lost when no session is current', () => {
    expect(sessionOwnership(started, list(null, started))).toEqual({
      state: 'lost',
      current: undefined,
    });
    expect(sessionOwnership(started, list(null))).toEqual({ state: 'lost', current: undefined });
  });

  it('sees a restart in an id that now belongs to another session', () => {
    const reused = session(1, 'worker', 5000);
    expect(sessionOwnership(started, list(1, reused))).toEqual({ state: 'restarted' });
  });
});
