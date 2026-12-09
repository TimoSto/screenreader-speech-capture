import { scopeAfterDelete, type SessionScope } from '#lib/core/sessions.js';
import type { createSessionsStore } from './sessions.svelte.js';
import type { createSpeechStore } from './speech.svelte.js';

type MonitorSessions = Pick<
  ReturnType<typeof createSessionsStore>,
  'sessions' | 'currentId' | 'start' | 'end' | 'delete' | 'refresh'
>;
type MonitorSpeech = Pick<ReturnType<typeof createSpeechStore>, 'clear' | 'clearAll'>;

/**
 * What the Monitor page does with sessions and speech together: each action, and which session the
 * page shows after it. `navigate` shows a scope (`null`: whatever the page shows by itself, the
 * current session or the speech outside any). Every action rejects with the bridge's message.
 */
export function createMonitor(
  sessions: MonitorSessions,
  speech: MonitorSpeech,
  navigate: (scope: SessionScope | null) => Promise<void>,
) {
  return {
    /** Starts a session and shows it, pinned, so it stays shown after it ends. */
    async start(name: string, run: string | null): Promise<void> {
      const started = await sessions.start(name, run);
      await navigate(started.id);
    },
    async end(id: number): Promise<void> {
      await sessions.end(id);
      // A session without entries is dropped by the bridge: don't keep showing it.
      if (!sessions.sessions.some((session) => session.id === id)) await navigate(null);
    },
    async clear(scope: SessionScope): Promise<void> {
      await speech.clear(scope);
      // The table empties through the feed; refresh so the counts in the list don't wait for the
      // next poll.
      await sessions.refresh();
    },
    /**
     * Wipes all speech and all ended sessions; the current one stays, empty. A shown session that
     * is gone falls back to the current one or the speech outside (`selectedScope`).
     */
    async clearAll(): Promise<void> {
      await speech.clearAll();
      await sessions.refresh();
    },
    /** Deletes an ended session and shows its neighbour. Does nothing for the speech outside. */
    async remove(scope: SessionScope): Promise<void> {
      if (typeof scope !== 'number') return;
      const next = scopeAfterDelete(scope, sessions.sessions);
      await sessions.delete(scope);
      await navigate(next);
    },
  };
}
