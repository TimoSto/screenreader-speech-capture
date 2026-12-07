import { describe, expect, it } from 'vitest';
import { LifecycleState } from './bridge-state.js';

describe('LifecycleState', () => {
  it('goes from starting over ready to stopping', () => {
    const state = new LifecycleState();
    expect(state.current()).toBe('starting');
    state.ready();
    expect(state.current()).toBe('ready');
    state.stopping();
    expect(state.current()).toBe('stopping');
  });

  it('stays stopping when startup completes during a shutdown', () => {
    const state = new LifecycleState();
    state.stopping();
    state.ready();
    expect(state.current()).toBe('stopping');
  });
});
