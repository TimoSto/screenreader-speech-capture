import { describe, expect, it } from 'vitest';
import { ConnectionState } from './connection-state.js';

const at = (ms: number) => new Date(ms);

/** A state whose connections open at 1, 2, 3 ms. */
function newState(): ConnectionState {
  let ms = 0;
  return new ConnectionState(() => at(++ms));
}

describe('ConnectionState', () => {
  it('has no listener and no connections before the start', () => {
    expect(newState().connectionStatus()).toEqual({ listener: null, connections: [] });
  });

  it('reports the listener, and keeps its address once it stops', () => {
    const state = newState();
    state.listening({ host: '0.0.0.0', port: 4449, encoding: 'utf-8' });
    expect(state.connectionStatus().listener).toEqual({
      listening: true,
      host: '0.0.0.0',
      port: 4449,
      encoding: 'utf-8',
    });
    state.stoppedListening();
    expect(state.connectionStatus().listener).toMatchObject({ listening: false, port: 4449 });
  });

  it('lists the open connections oldest first, with their voice, and forgets closed ones', () => {
    const state = newState();
    state.connectionOpened(1);
    state.connectionOpened(2);
    state.voiceIdentified(2, 'ssc5000');
    state.voiceIdentified(9, 'unknown');
    expect(state.connectionStatus().connections).toEqual([
      { id: 1, voice: null, connectedAt: at(1) },
      { id: 2, voice: 'ssc5000', connectedAt: at(2) },
    ]);
    state.connectionClosed(1);
    expect(state.connectionStatus().connections.map((c) => c.id)).toEqual([2]);
  });

  it('returns copies', () => {
    const state = newState();
    state.connectionOpened(1);
    // As code that ignores `readonly` would.
    (state.connectionStatus().connections[0] as { voice: string }).voice = 'changed';
    expect(state.connectionStatus().connections[0]!.voice).toBeNull();
  });
});
