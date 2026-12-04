import { getEventListeners } from 'node:events';
import { describe, expect, it } from 'vitest';
import { linkSignals } from './abort.js';

const listeners = (source: AbortController) => getEventListeners(source.signal, 'abort').length;

describe('linkSignals', () => {
  it('aborts with the reason of the first signal that aborts', () => {
    const [a, b] = [new AbortController(), new AbortController()];
    const { signal } = linkSignals(a.signal, b.signal);
    expect(signal.aborted).toBe(false);
    b.abort(new Error('b'));
    a.abort(new Error('a'));
    expect(signal.reason).toBe(b.signal.reason);
  });

  it('is aborted at once if one already is: the first of them in the list', () => {
    const [open, a, b] = [new AbortController(), new AbortController(), new AbortController()];
    b.abort(new Error('b'));
    a.abort(new Error('a'));
    const { signal, dispose } = linkSignals(open.signal, a.signal, b.signal);
    expect(signal.reason).toBe(a.signal.reason);
    dispose();
    expect(listeners(open)).toBe(0);
  });

  it('gives an Error also for a reason that is none', () => {
    const source = new AbortController();
    const { signal } = linkSignals(source.signal);
    source.abort('just text');
    expect(signal.reason).toEqual(new Error('The request was aborted'));
  });

  it('skips a signal that is not there', () => {
    const source = new AbortController();
    const { signal } = linkSignals(undefined, source.signal);
    source.abort(new Error('gone'));
    expect(signal.aborted).toBe(true);
  });

  it('takes its listeners off the signals when disposed', () => {
    const [a, b] = [new AbortController(), new AbortController()];
    const { signal, dispose } = linkSignals(a.signal, b.signal);
    expect([listeners(a), listeners(b)]).toEqual([1, 1]);
    dispose();
    expect([listeners(a), listeners(b)]).toEqual([0, 0]);
    a.abort();
    expect(signal.aborted).toBe(false);
  });
});
