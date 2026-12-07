import { describe, expect, it } from 'vitest';
import { LifecycleState } from './lifecycle-state.js';

describe('LifecycleState', () => {
  it('goes from starting over ready to stopping', () => {
    const state = new LifecycleState();
    expect(state.current()).toBe('starting');
    expect(state.ready()).toBe(true);
    expect(state.current()).toBe('ready');
    state.stopping();
    expect(state.current()).toBe('stopping');
  });

  it('stays stopping when startup completes during a shutdown', () => {
    const state = new LifecycleState();
    state.stopping();
    expect(state.ready()).toBe(false);
    expect(state.current()).toBe('stopping');
  });
});
