import { getEventListeners } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import {
  FakeProcessTree,
  FakeWindowSystem,
  MemoryLogger,
  RecordingInputInjector,
  windowId,
  silentSpeechLog,
} from '../../../test/fakes.js';
import { shuttingDown } from '../../domain/errors.js';
import type { InputHooks } from '../contracts/hooked-native-input.js';
import { InputQueue } from '../support/input-queue.js';
import {
  MODIFIER_HOLD_MS,
  MODIFIER_RERELEASE_MS,
  NativeInputService,
} from './native-input-service.js';

/** With `hang`, a sleep only ends when its signal aborts. */
function setup({ hang = false } = {}) {
  const injector = new RecordingInputInjector();
  const sleeps: number[] = [];
  const logger = new MemoryLogger();
  const log = silentSpeechLog(100);
  const clock = {
    now: () => new Date(0),
    monotonic: () => 0,
    sleep: (ms: number, signal?: AbortSignal) => {
      sleeps.push(ms);
      injector.calls.push(`sleep ${ms}`);
      if (signal?.aborted) return Promise.reject(signal.reason as Error);
      if (!hang) return Promise.resolve();
      return new Promise<void>((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason as Error), { once: true });
      });
    },
  };
  const windows = new FakeWindowSystem();
  // The Playwright server is process 100, its browser 101.
  const processTree = new FakeProcessTree([[101, 100]]);
  const pids: { playwright: number | null } = { playwright: 100 };
  const processes = { pid: () => pids.playwright };
  const shutdown = new AbortController();
  const service = new NativeInputService({
    injector,
    windows,
    processTree,
    processes,
    clock,
    log,
    logger,
    queue: new InputQueue({ shutdown: shutdown.signal, logger }),
  });
  const marked = () => log.page(0).entries.map((e) => `${e.kind} ${e.text}`);
  return { injector, windows, processTree, pids, sleeps, logger, service, shutdown, log, marked };
}

describe('NativeInputService', () => {
  it('holds the modifiers while the key is tapped and a moment after, then releases them twice in reverse', async () => {
    const { service, injector } = setup();
    await service.pressKeys({ keys: 'Control+Insert+T' });
    expect(injector.calls).toEqual([
      'down control',
      'down insert',
      'tap t',
      `sleep ${MODIFIER_HOLD_MS}`,
      'up insert',
      'up control',
      `sleep ${MODIFIER_RERELEASE_MS}`,
      'up insert',
      'up control',
    ]);
  });

  it('waits after a key only when it holds a modifier', async () => {
    const { service, sleeps } = setup();
    await service.pressKeys({ keys: 'a' });
    expect(sleeps).toEqual([]);
  });

  it('pauses between the chords of a sequence, not before the first', async () => {
    const { service, injector } = setup();
    await service.pressKeys({ keys: ['h', 'Insert+Down'], delayMs: 20 });
    expect(injector.calls).toEqual([
      'tap h',
      'sleep 20',
      'down insert',
      'tap down',
      `sleep ${MODIFIER_HOLD_MS}`,
      'up insert',
      `sleep ${MODIFIER_RERELEASE_MS}`,
      'up insert',
    ]);
  });

  it('releases a chord twice before the next chord goes down', async () => {
    const { service, injector } = setup();
    await service.pressKeys({ keys: ['Shift+Tab', 'Shift+Tab'], delayMs: 20 });
    const chord = [
      'down shift',
      'tap tab',
      `sleep ${MODIFIER_HOLD_MS}`,
      'up shift',
      `sleep ${MODIFIER_RERELEASE_MS}`,
      'up shift',
    ];
    expect(injector.calls).toEqual([...chord, 'sleep 20', ...chord]);
  });

  it.each([
    ['Shift', ['tap shift', `sleep ${MODIFIER_RERELEASE_MS}`, 'up shift']],
    [
      'Control+Shift',
      [
        'down control',
        'tap shift',
        `sleep ${MODIFIER_HOLD_MS}`,
        'up control',
        `sleep ${MODIFIER_RERELEASE_MS}`,
        'up shift',
        'up control',
      ],
    ],
  ])('releases the last key of %s once more, as it is a modifier', async (keys, calls) => {
    const { service, injector } = setup();
    await service.pressKeys({ keys });
    expect(injector.calls).toEqual(calls);
  });

  it('succeeds when only the second release fails, and logs a warning', async () => {
    const { service, injector, logger } = setup();
    const up = injector.keyUp.bind(injector);
    let ups = 0;
    injector.keyUp = (key) => (++ups === 2 ? Promise.reject(new Error('stuck')) : up(key));

    await expect(service.pressKeys({ keys: 'Shift+Tab' })).resolves.toBeDefined();

    expect(logger.lines).toContain('warn shift could not be released a second time (stuck)');
    expect(logger.lines.filter((line) => line.startsWith('error'))).toEqual([]);
  });

  it('sends nothing when one key of the sequence is not available', async () => {
    const { service, injector } = setup();
    injector.unsupported.add('numpadenter');
    await expect(service.pressKeys({ keys: ['h', 'Insert+numpadEnter'] })).rejects.toMatchObject({
      kind: 'input-disabled',
      message: 'no numpadenter here',
    });
    expect(injector.calls).toEqual([]);
  });

  it.each([
    ['keys', (s: NativeInputService) => s.pressKeys({ keys: 'h', expectedTarget: 'playwright' })],
    ['a click', (s: NativeInputService) => s.click({ x: 1, y: 2 })],
  ])('refuses %s at once when input is off, also behind queued input', async (_name, send) => {
    const { service, injector, marked } = setup();
    let open!: () => void;
    const opened = new Promise<void>((resolve) => (open = resolve));
    const earlier = service.pressKeys({ keys: 'a' }, { beforeInject: () => opened });
    injector.availability = { available: false, reason: 'no robotjs' };
    // Before `open()`: a request that waited for the queue would hang here.
    await expect(send(service)).rejects.toMatchObject({
      kind: 'input-disabled',
      message: 'Native input is not available: no robotjs',
    });
    expect(injector.calls).toEqual([]);
    expect(marked()).toEqual([]);
    injector.availability = { available: true, backend: 'fake' };
    open();
    await earlier;
  });

  it('checks the request before whether input is available', async () => {
    const { service, injector } = setup();
    injector.availability = { available: false, reason: 'no robotjs' };
    await expect(service.pressKeys({ keys: 'Nope' })).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('uses the default delay', async () => {
    const { service, sleeps } = setup();
    await service.pressKeys({ keys: ['a', 'b'] });
    expect(sleeps).toEqual([50]);
  });

  it('releases held modifiers when the key fails', async () => {
    const { service, injector } = setup();
    injector.failOn = 't';
    await expect(service.pressKeys({ keys: 'Insert+T' })).rejects.toThrow('cannot tap t');
    expect(injector.calls).toEqual([
      'down insert',
      'up insert',
      `sleep ${MODIFIER_RERELEASE_MS}`,
      'up insert',
    ]);
  });

  it('releases the other modifiers when one release fails', async () => {
    const { service, injector, logger } = setup();
    const up = injector.keyUp.bind(injector);
    injector.keyUp = (key) => (key === 'shift' ? Promise.reject(new Error('stuck')) : up(key));

    await expect(service.pressKeys({ keys: 'Control+Shift+Home' })).rejects.toThrow('stuck');

    expect(injector.calls).toEqual([
      'down control',
      'down shift',
      'tap home',
      `sleep ${MODIFIER_HOLD_MS}`,
      'up control',
      `sleep ${MODIFIER_RERELEASE_MS}`,
      'up control',
    ]);
    expect(logger.lines).toContain(
      'error shift could not be released, it may still be held down (stuck)',
    );
  });

  it("reports the key's error when releasing fails too", async () => {
    const { service, injector, logger } = setup();
    injector.failOn = 't';
    injector.keyUp = () => Promise.reject(new Error('stuck'));

    await expect(service.pressKeys({ keys: 'Insert+T' })).rejects.toThrow('cannot tap t');

    expect(logger.lines).toContain(
      'error insert could not be released, it may still be held down (stuck)',
    );
  });

  it('checks the whole request before sending anything', async () => {
    const { service, injector } = setup();
    await expect(service.pressKeys({ keys: ['a', 'Bogus'] })).rejects.toMatchObject({
      kind: 'invalid',
    });
    await expect(service.pressKeys({ keys: [] })).rejects.toMatchObject({
      kind: 'invalid',
    });
    await expect(service.pressKeys({ keys: 'a', delayMs: -1 })).rejects.toMatchObject({
      details: { field: 'delayMs' },
    });
    expect(injector.calls).toEqual([]);
  });

  it('clicks with the left button by default', async () => {
    const { service, injector } = setup();
    await service.click({ x: 640, y: 12 });
    await service.click({ x: -5, y: 3, button: 'right' });
    expect(injector.calls).toEqual(['click left 640,12', 'click right -5,3']);
  });

  it('rejects bad coordinates and buttons', async () => {
    const { service } = setup();
    await expect(service.click({ x: 1.5, y: 0 })).rejects.toMatchObject({
      details: { field: 'x' },
    });
    await expect(service.click({ x: 0, y: 1e9 })).rejects.toMatchObject({
      details: { field: 'y' },
    });
    await expect(service.click({ x: 0, y: 0, button: 'x' as 'left' })).rejects.toMatchObject({
      details: { field: 'button' },
    });
  });

  it('runs requests one after the other and survives a failure', async () => {
    const { service, injector } = setup();
    const events: string[] = [];
    const slow = injector.keyTap.bind(injector);
    injector.keyTap = async (key) => {
      events.push(`start ${key}`);
      await new Promise((resolve) => setTimeout(resolve, 5));
      await slow(key);
      events.push(`end ${key}`);
    };
    injector.failOn = 'b';
    const results = await Promise.allSettled([
      service.pressKeys({ keys: 'a' }),
      service.pressKeys({ keys: 'b' }),
      service.pressKeys({ keys: 'c' }),
    ]);
    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
    expect(events).toEqual(['start a', 'end a', 'start b', 'start c', 'end c']);
  });

  it('runs beforeInject in the queue, right before the input', async () => {
    const { service, injector } = setup();
    const first = service.pressKeys({ keys: 'a' });
    const second = service.click(
      { x: 1, y: 2 },
      { beforeInject: () => void injector.calls.push('before click') },
    );
    await Promise.all([first, second]);
    expect(injector.calls).toEqual(['tap a', 'before click', 'click left 1,2']);
  });

  it('sends nothing when beforeInject rejects', async () => {
    const { service, injector } = setup();
    await expect(
      service.pressKeys({ keys: 'a' }, { beforeInject: () => Promise.reject(new Error('no')) }),
    ).rejects.toThrow('no');
    expect(injector.calls).toEqual([]);
  });

  it('checks the request before beforeInject runs', async () => {
    const { service } = setup();
    let ran = false;
    await expect(
      service.pressKeys({ keys: 'Nope' }, { beforeInject: () => void (ran = true) }),
    ).rejects.toMatchObject({ kind: 'invalid' });
    expect(ran).toBe(false);
  });
});

describe('the window input goes to', () => {
  it('names the window in front for keys and clicks', async () => {
    const { service, windows } = setup();
    windows.addWindow(42, 'Checkout - Chromium');
    windows.addWindow(7, 'Editor');
    const window = { pid: 42, title: 'Checkout - Chromium' };
    await expect(service.pressKeys({ keys: 'Enter' })).resolves.toEqual({ window });
    await expect(service.click({ x: 1, y: 2 })).resolves.toEqual({ window });
  });

  it('reads it in the queue, after beforeInject and before the first chord', async () => {
    const { service, windows, injector } = setup();
    windows.addWindow(1, 'First');
    const popup = { id: windowId(2), pid: 2, title: 'Popup' };
    // A window that comes up with the first chord doesn't show: the sequence started in front.
    const tap = injector.keyTap.bind(injector);
    injector.keyTap = (key) => {
      windows.windows.unshift({ ...popup, title: 'Later' });
      return tap(key);
    };
    const sent = await service.pressKeys(
      { keys: ['a', 'b'] },
      { beforeInject: () => void windows.windows.unshift(popup) },
    );
    expect(sent).toEqual({ window: { pid: 2, title: 'Popup' } });
  });

  it('says that no window was in front', async () => {
    const { service } = setup();
    await expect(service.pressKeys({ keys: 'a' })).resolves.toEqual({ window: null });
  });

  it('leaves it out where windows cannot be read', async () => {
    const { service, windows } = setup();
    windows.foregroundWindow = () => Promise.resolve(undefined);
    await expect(service.click({ x: 1, y: 2 })).resolves.toStrictEqual({});
  });

  it('sends the input although reading the window fails', async () => {
    const { service, windows, injector, logger } = setup();
    windows.foregroundWindow = () => Promise.reject(new Error('GetForegroundWindow failed'));
    await expect(service.pressKeys({ keys: 'a' })).resolves.toStrictEqual({});
    expect(injector.calls).toEqual(['tap a']);
    expect(logger.lines).toContain(
      'warn input: the foreground window could not be read (GetForegroundWindow failed)',
    );
  });

  it('sends nothing when the client leaves while the window is read', async () => {
    const { service, windows, injector } = setup();
    const client = new AbortController();
    windows.foregroundWindow = () => {
      client.abort(new Error('the client hung up'));
      return Promise.resolve(null);
    };
    await expect(service.pressKeys({ keys: 'a', signal: client.signal })).rejects.toThrow(
      'hung up',
    );
    await expect(service.click({ x: 1, y: 2 })).resolves.toEqual({ window: null });
    expect(injector.calls).toEqual(['click left 1,2']);
  });
});

describe('input whose client left', () => {
  const hungUp = () => new Error('the client hung up');
  const taps = (calls: string[]) => calls.filter((call) => !call.startsWith('sleep'));

  /** A promise and the function that resolves it. */
  function gate() {
    let open!: () => void;
    const opened = new Promise<void>((resolve) => (open = resolve));
    return { open, opened };
  }

  it('drops a queued request, and runs the ones after it', async () => {
    const { service, injector, logger } = setup();
    const client = new AbortController();
    const { open, opened } = gate();
    const first = service.pressKeys({ keys: 'a' }, { beforeInject: () => opened });
    const second = service.pressKeys({ keys: 'b', signal: client.signal });
    const third = service.pressKeys({ keys: 'c' });
    client.abort(hungUp());
    open();
    await expect(second).rejects.toThrow('the client hung up');
    await Promise.all([first, third]);
    expect(injector.calls).toEqual(['tap a', 'tap c']);
    expect(logger.lines).toContain('warn keys b: 0 of 1 chords sent (the client hung up)');
  });

  it('sends nothing for a client that had left before the request', async () => {
    const { service, injector } = setup();
    const signal = AbortSignal.abort(hungUp());
    await expect(service.pressKeys({ keys: 'a', signal })).rejects.toThrow('hung up');
    await expect(service.click({ x: 1, y: 2, signal })).rejects.toThrow('hung up');
    expect(injector.calls).toEqual([]);
  });

  it('stops a sequence during the pause, and says how much was sent', async () => {
    const { service, injector, logger } = setup({ hang: true });
    const client = new AbortController();
    const sent = service.pressKeys({ keys: ['a', 'b', 'c'], signal: client.signal });
    await vi.waitFor(() => expect(injector.calls).toContain('sleep 50'));
    client.abort(hungUp());
    await expect(sent).rejects.toThrow('the client hung up');
    expect(taps(injector.calls)).toEqual(['tap a']);
    expect(logger.lines).toContain('warn keys a b c: 1 of 3 chords sent (the client hung up)');
  });

  it('completes the chord it is in, releasing the modifiers', async () => {
    const { service, injector } = setup();
    const client = new AbortController();
    const down = injector.keyDown.bind(injector);
    injector.keyDown = (key) => {
      client.abort(hungUp());
      return down(key);
    };
    await expect(
      service.pressKeys({ keys: ['Insert+T', 'x'], signal: client.signal }),
    ).rejects.toThrow('hung up');
    expect(taps(injector.calls)).toEqual(['down insert', 'tap t', 'up insert', 'up insert']);
  });

  it('completes the hold when the client hangs up during it', async () => {
    const { service, injector } = setup();
    const client = new AbortController();
    const tap = injector.keyTap.bind(injector);
    injector.keyTap = (key) => {
      client.abort(hungUp());
      return tap(key);
    };
    await expect(
      service.pressKeys({ keys: ['Shift+Tab', 'x'], signal: client.signal }),
    ).rejects.toThrow('hung up');
    expect(injector.calls).toEqual([
      'down shift',
      'tap tab',
      `sleep ${MODIFIER_HOLD_MS}`,
      'up shift',
      `sleep ${MODIFIER_RERELEASE_MS}`,
      'up shift',
      // The hang-up is seen in the pause before the next chord, which isn't sent.
      'sleep 50',
    ]);
  });

  it('succeeds when the client leaves after the last chord was started', async () => {
    const { service, injector, logger } = setup();
    const client = new AbortController();
    const tap = injector.keyTap.bind(injector);
    injector.keyTap = (key) => {
      client.abort(hungUp());
      return tap(key);
    };
    await service.pressKeys({ keys: 'a', signal: client.signal });
    expect(logger.lines.filter((line) => line.startsWith('warn'))).toEqual([]);
  });

  it('does not click when the client left while beforeInject ran', async () => {
    const { service, injector, logger } = setup();
    const client = new AbortController();
    await expect(
      service.click(
        { x: 1, y: 2, signal: client.signal },
        { beforeInject: () => client.abort(hungUp()) },
      ),
    ).rejects.toThrow('hung up');
    expect(injector.calls).toEqual([]);
    expect(logger.lines).toContain('warn click not sent (the client hung up)');
  });

  describe('beforeQueue', () => {
    it('is not run for a request that fails its checks', async () => {
      const { service } = setup();
      const beforeQueue = vi.fn();
      await expect(service.pressKeys({ keys: 'Nope' }, { beforeQueue })).rejects.toThrow();
      expect(beforeQueue).not.toHaveBeenCalled();
    });

    it('runs outside the queue: other input goes first meanwhile', async () => {
      const { service, injector } = setup();
      const { open, opened } = gate();
      const waiting = service.pressKeys({ keys: 'a' }, { beforeQueue: () => opened });
      await service.click({ x: 1, y: 2 });
      await service.pressKeys({ keys: 'b' });
      open();
      await waiting;
      expect(taps(injector.calls)).toEqual(['click left 1,2', 'tap b', 'tap a']);
    });

    it.each([
      [
        'keys',
        (s: NativeInputService, hooks: InputHooks, signal: AbortSignal) =>
          s.pressKeys({ keys: 'a', signal }, hooks),
        'warn keys a: 0 of 1 chords sent (the client hung up)',
      ],
      [
        'a click',
        (s: NativeInputService, hooks: InputHooks, signal: AbortSignal) =>
          s.click({ x: 1, y: 2, signal }, hooks),
        'warn click not sent (the client hung up)',
      ],
    ])(
      'sends no %s when the client left while it ran, and logs that',
      async (_name, send, line) => {
        const { service, injector, logger } = setup();
        const client = new AbortController();
        const beforeQueue = () => {
          client.abort(hungUp());
          throw hungUp();
        };
        await expect(send(service, { beforeQueue }, client.signal)).rejects.toThrow('hung up');
        expect(injector.calls).toEqual([]);
        expect(logger.lines).toContain(line);
        await service.pressKeys({ keys: 'z' });
        expect(taps(injector.calls)).toEqual(['tap z']);
      },
    );
  });

  it('pauses between chords even with delayMs 0, so a hang-up is seen', async () => {
    const { service, sleeps } = setup();
    await service.pressKeys({ keys: ['a', 'b', 'c'], delayMs: 0 });
    expect(sleeps).toEqual([0, 0]);
  });

  it('on shutdown, stops the sequence and refuses queued and later input', async () => {
    const { service, injector, shutdown } = setup({ hang: true });
    const running = service.pressKeys({ keys: ['a', 'b'] });
    const queued = service.click({ x: 1, y: 2 });
    await vi.waitFor(() => expect(injector.calls).toContain('sleep 50'));
    shutdown.abort(shuttingDown());
    for (const request of [running, queued, service.pressKeys({ keys: 'c' })]) {
      await expect(request).rejects.toMatchObject({ kind: 'unavailable' });
    }
    expect(taps(injector.calls)).toEqual(['tap a']);
  });

  it('takes its listeners off the shutdown signal once a request ends', async () => {
    const { service, injector, shutdown } = setup();
    const client = new AbortController();
    await service.click({ x: 1, y: 2 });
    injector.failOn = 't';
    await expect(service.pressKeys({ keys: 't' })).rejects.toThrow('cannot tap t');
    client.abort(new Error('the client hung up'));
    await expect(service.click({ x: 1, y: 2, signal: client.signal })).rejects.toThrow('hung up');
    expect(getEventListeners(shutdown.signal, 'abort')).toHaveLength(0);
  });
});

describe('NativeInputService with an expected target', () => {
  it('sends to a window of the target browser and answers with it', async () => {
    const { service, injector, windows } = setup();
    windows.addWindow(101, 'Checkout - Chromium');
    await expect(
      service.pressKeys({ keys: 'Enter', expectedTarget: 'playwright' }),
    ).resolves.toEqual({
      window: { pid: 101, title: 'Checkout - Chromium' },
    });
    expect(injector.calls).toEqual(['tap enter']);
  });

  it.each([['another application', 'playwright', 900]] as const)(
    'sends nothing to %s (expected %s)',
    async (_what, expectedTarget, pid) => {
      const { service, injector, windows, logger } = setup();
      windows.addWindow(pid, 'Terminal');
      await expect(service.pressKeys({ keys: 'Enter', expectedTarget })).rejects.toMatchObject({
        kind: 'wrong-window',
        expectedTarget,
        sentChords: 0,
        totalChords: 1,
        window: { pid, title: 'Terminal' },
      });
      expect(injector.calls).toEqual([]);
      expect(logger.lines.join('\n')).toContain('keys Enter: 0 of 1 chords sent');
    },
  );

  it('stops a sequence before the chord whose window is another one', async () => {
    const { service, injector, windows } = setup();
    windows.addWindow(101, 'Checkout - Chromium');
    const tap = injector.keyTap.bind(injector);
    injector.keyTap = async (key) => {
      await tap(key);
      if (key === 'b') windows.windows.unshift({ ...windows.windows[0]!, pid: 900 });
    };
    await expect(
      service.pressKeys({ keys: ['a', 'b', 'c'], expectedTarget: 'playwright' }),
    ).rejects.toMatchObject({
      kind: 'wrong-window',
      sentChords: 2,
      totalChords: 3,
    });
    expect(injector.calls).toEqual(['tap a', 'sleep 50', 'tap b', 'sleep 50']);
  });

  it('checks after beforeInject', async () => {
    const { service, injector, windows } = setup();
    windows.addWindow(101, 'Checkout - Chromium');
    await expect(
      service.pressKeys(
        { keys: 'a', expectedTarget: 'playwright' },
        { beforeInject: () => void (windows.windows = []) },
      ),
    ).rejects.toMatchObject({ kind: 'wrong-window', window: null });
    expect(injector.calls).toEqual([]);
  });

  it.each([
    [
      'the service is not running',
      ({ pids }: ReturnType<typeof setup>) => void (pids.playwright = null),
    ],
    [
      'windows cannot be read',
      ({ windows }: ReturnType<typeof setup>) =>
        void (windows.foregroundWindow = () => Promise.resolve(undefined)),
    ],
    [
      'reading the window fails',
      ({ windows }: ReturnType<typeof setup>) =>
        void (windows.foregroundWindow = () => Promise.reject(new Error('boom'))),
    ],
    [
      'reading the processes fails',
      ({ processTree }: ReturnType<typeof setup>) =>
        void (processTree.treeOf = () => Promise.reject(new Error('boom'))),
    ],
  ])('sends nothing when %s', async (_what, breakIt) => {
    const context = setup();
    context.windows.addWindow(101, 'Checkout - Chromium');
    breakIt(context);
    await expect(
      context.service.pressKeys({ keys: 'a', expectedTarget: 'playwright' }),
    ).rejects.toMatchObject({ kind: 'wrong-window', sentChords: 0 });
    expect(context.injector.calls).toEqual([]);
  });

  it('sends nothing when the client leaves during the check', async () => {
    const { service, injector, windows, processTree } = setup();
    windows.addWindow(101, 'Checkout - Chromium');
    const client = new AbortController();
    const tree = processTree.treeOf.bind(processTree);
    processTree.treeOf = (pid) => {
      client.abort(new Error('the client hung up'));
      return tree(pid);
    };
    await expect(
      service.pressKeys({ keys: 'a', expectedTarget: 'playwright', signal: client.signal }),
    ).rejects.toThrow('the client hung up');
    expect(injector.calls).toEqual([]);
  });

  it('rejects an unknown target', async () => {
    const { service, injector } = setup();
    await expect(
      service.pressKeys({ keys: 'a', expectedTarget: 'editor' as 'playwright' }),
    ).rejects.toMatchObject({ details: { field: 'expectedTarget' } });
    expect(injector.calls).toEqual([]);
  });
});

describe('the marker of an input', () => {
  it('puts one marker per request into the speech log, before the first input', async () => {
    const { service, injector, log, marked } = setup();
    const markersAtFirstInput: number[] = [];
    const tap = injector.keyTap.bind(injector);
    injector.keyTap = (key) => {
      markersAtFirstInput.push(log.page(0).entries.length);
      return tap(key);
    };
    await service.pressKeys({ keys: ['h', 'Insert + Down'] });
    await service.click({ x: 120, y: -4 });
    expect(marked()).toEqual(['marker keys: h Insert+Down', 'marker click: left 120,-4']);
    expect(markersAtFirstInput).toEqual([1, 1]);
  });

  it('adds none with mark: false', async () => {
    const { service, injector, marked } = setup();
    await service.pressKeys({ keys: 'h', mark: false });
    await service.click({ x: 1, y: 2, mark: false });
    expect(injector.calls).toEqual(['tap h', 'click left 1,2']);
    expect(marked()).toEqual([]);
  });

  it('runs onSend after the marker', async () => {
    const { service, log } = setup();
    let head: number | undefined;
    await service.pressKeys({ keys: 'h' }, { onSend: () => (head = log.headSeq) });
    expect(head).toBe(log.page(0).entries[0]?.seq);
  });

  it('adds none when nothing is sent', async () => {
    const { service, injector, marked } = setup();
    await expect(service.pressKeys({ keys: 'Nope' })).rejects.toThrow();
    injector.unsupported.add('numpadenter');
    await expect(service.pressKeys({ keys: 'numpadEnter' })).rejects.toThrow();
    await expect(
      service.pressKeys({ keys: 'h', expectedTarget: 'playwright' }),
    ).rejects.toMatchObject({
      kind: 'wrong-window',
    });
    await expect(
      service.click({ x: 1, y: 2, signal: AbortSignal.abort(new Error('gone')) }),
    ).rejects.toThrow('gone');
    injector.availability = { available: false, reason: 'no robotjs' };
    await expect(service.pressKeys({ keys: 'h' })).rejects.toThrow('no robotjs');
    expect(marked()).toEqual([]);
  });

  it('keeps it when a later chord fails', async () => {
    const { service, injector, marked } = setup();
    injector.failOn = 't';
    await expect(service.pressKeys({ keys: ['h', 't'] })).rejects.toThrow('cannot tap t');
    expect(marked()).toEqual(['marker keys: h t']);
  });

  it('cuts a label that is too long for a marker', async () => {
    const { service, log } = setup();
    await service.pressKeys({ keys: Array<string>(100).fill('Control+Shift+Alt+numpadEnter') });
    expect(log.page(0).entries[0]?.text.length).toBeLessThanOrEqual(1000);
  });
});
