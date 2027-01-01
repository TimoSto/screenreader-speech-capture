import { httpError } from '../../adapters/out/http/http-error.js';
import { describe, expect, it, vi } from 'vitest';
import { FakeBridgeApi, FakeClock } from '../../../test/fakes.js';
import { BridgeUnreachableError, IncompatibleBridgeError } from '../../domain/errors.js';
import type { OnSpeechOptions } from '../ports/in/speech-capture.js';
import { startLiveFeed, type LiveFeedDeps } from './live-feed.js';

function setup() {
  const api = new FakeBridgeApi();
  api.clock = new FakeClock();
  const deps: LiveFeedDeps = { api, warn: vi.fn() };
  return { api, deps };
}

/** Subscribes and logs everything the feed reports, as short strings. */
function subscribe(deps: LiveFeedDeps, options: OnSpeechOptions = {}) {
  const log: string[] = [];
  const errors: { error: Error; retrying: boolean }[] = [];
  const stop = startLiveFeed(deps, (entry) => log.push(`${entry.seq} ${entry.text}`), {
    onClear: () => log.push('clear'),
    onTruncated: () => log.push('truncated'),
    onError: (error, { retrying }) => errors.push({ error, retrying }),
    ...options,
  });
  return { log, errors, stop };
}

describe('live feed', () => {
  it('delivers live speech and clears', async () => {
    const { api, deps } = setup();
    api.speak('before');
    const { log, errors } = subscribe(deps);
    await vi.waitFor(() => expect(api.openStreams).toBe(1));
    expect(api.calls).toEqual(['stream null']);
    api.speak('Submit, button');
    await api.mark('step');
    await api.clear();
    api.speak('after');
    await vi.waitFor(() => expect(log).toEqual(['2 Submit, button', 'clear', '4 after']));
    expect(errors).toEqual([]);
  });

  it('reports sessions that start and end', async () => {
    const { api, deps } = setup();
    const { log } = subscribe(deps, {
      onSession: (s) => log.push(`session ${s.id} ${s.endedAt === null ? 'started' : 'ended'}`),
    });
    await vi.waitFor(() => expect(api.openStreams).toBe(1));
    await api.startSession({ name: 'one' });
    api.speak('hello');
    await api.endSession();
    await vi.waitFor(() =>
      expect(log).toEqual(['session 1 started', '1 hello', 'session 1 ended']),
    );
  });

  it('delivers markers with includeMarkers and replays the buffer with since', async () => {
    const { api, deps } = setup();
    api.speak('one');
    await api.mark('step');
    api.speak('two');
    const { log } = subscribe(deps, { since: 1, includeMarkers: true });
    await vi.waitFor(() => expect(log).toEqual(['2 step', '3 two']));
    expect(api.calls).toContain('stream 1');
    api.emit({ type: 'truncated' });
    await vi.waitFor(() => expect(log).toEqual(['2 step', '3 two', 'truncated']));
  });

  it('reconnects after a lost connection from the last seq, losing and repeating nothing', async () => {
    const { api, deps } = setup();
    const { log, errors } = subscribe(deps);
    await vi.waitFor(() => expect(api.openStreams).toBe(1));
    api.speak('a', 'b');
    await vi.waitFor(() => expect(log).toEqual(['1 a', '2 b']));
    const lost = new BridgeUnreachableError('http://vm:5151');
    api.dropStreams(lost);
    api.speak('c'); // while the feed is down
    await vi.waitFor(() => expect(log).toEqual(['1 a', '2 b', '3 c']));
    expect(api.calls).toContain('stream 2');
    expect(errors).toEqual([{ error: lost, retrying: true }]);
  });

  it('goes on into a restarted bridge, and reports the gap', async () => {
    const { api, deps } = setup();
    const { log, errors } = subscribe(deps);
    await vi.waitFor(() => expect(api.openStreams).toBe(1));
    api.speak('a', 'b');
    await vi.waitFor(() => expect(log).toEqual(['1 a', '2 b']));
    api.restart();
    api.speak('x', 'y');
    await vi.waitFor(() => expect(log).toEqual(['1 a', '2 b', 'truncated', '1001 x', '1002 y']));
    expect(api.calls.filter((c) => c.startsWith('stream'))).toEqual(['stream null', 'stream 2']);
    expect(errors.map((e) => e.retrying)).toEqual([true]);
  });

  it('stops for good on an incompatible bridge', async () => {
    const { api, deps } = setup();
    api.apiVersion = '2.0';
    const { errors } = subscribe(deps);
    await vi.waitFor(() => expect(errors).toHaveLength(1));
    expect(errors[0]).toMatchObject({ retrying: false });
    expect(errors[0]!.error).toBeInstanceOf(IncompatibleBridgeError);
  });

  it('stops for good when the stream answers with a 4xx', async () => {
    const { api, deps } = setup();
    api.failures = [httpError(404, 'NOT_FOUND', 'nope')];
    const { errors } = subscribe(deps);
    await vi.waitFor(() => expect(errors).toHaveLength(1));
    expect(errors[0]).toMatchObject({ retrying: false });
    expect(api.calls).toEqual(['stream null']);
    expect(api.openStreams).toBe(0);
  });

  it('reports a throwing listener and goes on', async () => {
    const { api, deps } = setup();
    const errors: boolean[] = [];
    const seen: string[] = [];
    startLiveFeed(
      deps,
      (entry) => {
        seen.push(entry.text);
        if (entry.text === 'bad') throw new Error('listener bug');
      },
      { onError: (_e, { retrying }) => errors.push(retrying) },
    );
    await vi.waitFor(() => expect(api.openStreams).toBe(1));
    api.speak('bad', 'good');
    await vi.waitFor(() => expect(seen).toEqual(['bad', 'good']));
    expect(errors).toEqual([true]);
  });

  /* eslint-disable @typescript-eslint/no-misused-promises -- async callbacks on purpose */
  it('reports what async callbacks reject with, and goes on', async () => {
    const { api, deps } = setup();
    const errors: [string, boolean][] = [];
    const seen: string[] = [];
    // `async` functions pass as callbacks that return nothing.
    const failing = (what: string) => () => Promise.reject(new Error(what));
    startLiveFeed(
      deps,
      (entry) => {
        seen.push(entry.text);
        return failing(entry.text)();
      },
      {
        onClear: failing('clear'),
        onSession: failing('session'),
        onError: (error, { retrying }) => errors.push([error.message, retrying]),
      },
    );
    await vi.waitFor(() => expect(api.openStreams).toBe(1));
    api.speak('a');
    await api.clear();
    await api.startSession({ name: 'one' });
    api.speak('b');
    await vi.waitFor(() =>
      expect(errors).toEqual([
        ['a', true],
        ['clear', true],
        ['session', true],
        ['b', true],
      ]),
    );
    expect(seen).toEqual(['a', 'b']);
  });

  // Vitest fails the run on a rejection nobody handles.
  it('swallows what an async onError rejects with', async () => {
    const { api, deps } = setup();
    const onError = vi.fn(() => Promise.reject(new Error('onError bug')));
    const seen: string[] = [];
    startLiveFeed(
      deps,
      (entry) => {
        seen.push(entry.text);
        throw new Error('listener bug');
      },
      { onError },
    );
    await vi.waitFor(() => expect(api.openStreams).toBe(1));
    api.speak('a', 'b');
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(seen).toEqual(['a', 'b']);
  });
  /* eslint-enable @typescript-eslint/no-misused-promises */

  it('unsubscribing closes the feed', async () => {
    const { api, deps } = setup();
    const { log, errors, stop } = subscribe(deps);
    await vi.waitFor(() => expect(api.openStreams).toBe(1));
    stop();
    stop();
    await vi.waitFor(() => expect(api.openStreams).toBe(0));
    api.speak('late');
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(log).toEqual([]);
    expect(errors).toEqual([]);
  });
});

describe('a feed that stops for good', () => {
  it('warns when nobody listens for errors', async () => {
    const { api, deps } = setup();
    api.failures = [new IncompatibleBridgeError('2.0', '1.3')];
    startLiveFeed(deps, () => undefined);
    await vi.waitFor(() =>
      expect(deps.warn).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining('the live speech feed stopped: The bridge speaks API 2.0'),
      ),
    );
  });

  it('leaves it to onError otherwise', async () => {
    const { api, deps } = setup();
    api.failures = [new IncompatibleBridgeError('2.0', '1.3')];
    const { errors } = subscribe(deps);
    await vi.waitFor(() => expect(errors).toMatchObject([{ retrying: false }]));
    expect(deps.warn).not.toHaveBeenCalled();
  });
});

describe('a callback that fails', () => {
  const bug = new Error('callback bug');
  const rejects = () => Promise.reject(bug);
  const throws = () => {
    throw bug;
  };
  /* eslint-disable @typescript-eslint/no-misused-promises -- async callbacks on purpose */
  it.each<[string, () => void, OnSpeechOptions]>([
    ['listener throws', throws, {}],
    ['listener rejects', rejects, {}],
    ['onSession throws', () => undefined, { onSession: throws }],
    ['onSession rejects', () => undefined, { onSession: rejects }],
    ['onClear throws', () => undefined, { onClear: throws }],
    ['onClear rejects', () => undefined, { onClear: rejects }],
    ['onTruncated throws', () => undefined, { onTruncated: throws }],
    ['onTruncated rejects', () => undefined, { onTruncated: rejects }],
  ])('warns once per subscription without onError: %s', async (_name, listener, options) => {
    const { api, deps } = setup();
    const seen: string[] = [];
    startLiveFeed(
      deps,
      (entry) => {
        seen.push(entry.text);
        return listener();
      },
      options,
    );
    await vi.waitFor(() => expect(api.openStreams).toBe(1));
    for (const text of ['a', 'b']) {
      api.speak(text);
      await api.startSession({ name: text });
      await api.clear();
      api.emit({ type: 'truncated' });
    }
    api.speak('last');
    await vi.waitFor(() => expect(seen).toEqual(['a', 'b', 'last']));
    await vi.waitFor(() =>
      expect(deps.warn).toHaveBeenCalledExactlyOnceWith(
        expect.stringMatching(/^an onSpeech callback failed[^]*Error: callback bug/),
      ),
    );
  });

  it.each([
    ['throws', throws, undefined],
    ['rejects', rejects, undefined],
    ['throws, with onError', throws, vi.fn()],
    ['rejects, with onError', rejects, vi.fn()],
  ])('warns when the callback unsubscribes and then %s', async (_name, fail, onError) => {
    const { api, deps } = setup();
    const stop = startLiveFeed(
      deps,
      () => {
        stop();
        return fail();
      },
      { onError },
    );
    await vi.waitFor(() => expect(api.openStreams).toBe(1));
    api.speak('a');
    await vi.waitFor(() => expect(deps.warn).toHaveBeenCalledOnce());
    if (onError !== undefined) expect(onError).not.toHaveBeenCalled();
  });
  /* eslint-enable @typescript-eslint/no-misused-promises */

  it('leaves it to onError otherwise', async () => {
    const { api, deps } = setup();
    const { errors } = subscribe(deps, { onClear: throws });
    await vi.waitFor(() => expect(api.openStreams).toBe(1));
    await api.clear();
    await vi.waitFor(() => expect(errors).toEqual([{ error: bug, retrying: true }]));
    expect(deps.warn).not.toHaveBeenCalled();
  });
});

it('reconnects without a warning when nobody listens for errors', async () => {
  const { api, deps } = setup();
  const seen: string[] = [];
  startLiveFeed(deps, (entry) => seen.push(entry.text));
  await vi.waitFor(() => expect(api.openStreams).toBe(1));
  api.speak('a');
  await vi.waitFor(() => expect(seen).toEqual(['a']));
  api.dropStreams(new BridgeUnreachableError('http://vm:5151'));
  api.speak('b');
  await vi.waitFor(() => expect(seen).toEqual(['a', 'b']));
  expect(deps.warn).not.toHaveBeenCalled();
});
