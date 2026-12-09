import { describe, expect, it } from 'vitest';
import type { SessionScope } from '#lib/core/sessions.js';
import { createMonitor } from './monitor.svelte.js';
import { sessionWith } from '../../test/session.js';

const session = (id: number) => sessionWith({ id, name: `session ${id}`, entries: 1 });

/** `kept`: the sessions the bridge still lists after an end. */
function setup({ kept = [2, 1] } = {}) {
  const calls: string[] = [];
  const done = (call: string) => {
    calls.push(call);
    return Promise.resolve();
  };
  const sessions = {
    sessions: [session(2), session(1)],
    currentId: 2 as number | null,
    start: async (name: string) => {
      await done(`start ${name}`);
      return session(3);
    },
    end: (id: number) => {
      sessions.sessions = kept.map(session);
      return done(`end ${id}`);
    },
    delete: (id: number) => done(`delete ${id}`),
    refresh: () => done('refresh'),
  };
  const speech = {
    clear: (scope: SessionScope) => done(`clear ${scope}`),
    clearAll: () => done('clear all'),
  };
  const monitor = createMonitor(sessions, speech, (scope) => done(`show ${scope}`));
  return { monitor, calls };
}

describe('monitor', () => {
  it('shows a session it started', async () => {
    const { monitor, calls } = setup();
    await monitor.start('checkout', null);
    expect(calls).toEqual(['start checkout', 'show 3']);
  });

  it('keeps showing a session that is still listed after its end', async () => {
    const { monitor, calls } = setup();
    await monitor.end(2);
    expect(calls).toEqual(['end 2']);
  });

  it('leaves a session the bridge dropped at its end', async () => {
    const { monitor, calls } = setup({ kept: [1] });
    await monitor.end(2);
    expect(calls).toEqual(['end 2', 'show null']);
  });

  it('reads the list again after a clear', async () => {
    const { monitor, calls } = setup();
    await monitor.clear('none');
    expect(calls).toEqual(['clear none', 'refresh']);
  });

  it('reads the list again after wiping everything', async () => {
    const { monitor, calls } = setup();
    await monitor.clearAll();
    expect(calls).toEqual(['clear all', 'refresh']);
  });

  it('deletes a session and shows its neighbour', async () => {
    const { monitor, calls } = setup();
    await monitor.remove(2);
    expect(calls).toEqual(['delete 2', 'show 1']);
  });

  it('deletes nothing for the speech outside any session', async () => {
    const { monitor, calls } = setup();
    await monitor.remove('none');
    expect(calls).toEqual([]);
  });
});
