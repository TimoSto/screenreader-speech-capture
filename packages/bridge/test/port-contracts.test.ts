// What the driven ports promise, run against the production adapter and against the fake the other
// tests use, so a fake can't be stricter or laxer than the bridge. A new promise of a port gets a
// test here.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { TcpListener } from '../src/adapters/in/tcp/tcp-listener.js';
import type { Prepare } from '../src/adapters/common/process/service-launch.js';
import { NodeEventLoop } from '../src/adapters/out/clock/node-event-loop.js';
import { SystemClock } from '../src/adapters/out/clock/system-clock.js';
import { FsConfigStore } from '../src/adapters/out/fs-config/fs-config-store.js';
import { DisabledInputInjector } from '../src/adapters/out/input/disabled-input-injector.js';
import { DisabledWindowSystem } from '../src/adapters/out/input/disabled-window-system.js';
import { InProcessEventBus } from '../src/adapters/out/memory/in-process-event-bus.js';
import { ListenHostCheck } from '../src/adapters/out/net/listen-host-check.js';
import { childProcessRunner } from '../src/adapters/out/process/child-process-runner.js';
import { ProcessTrees } from '../src/adapters/out/process/process-tree.js';
import { runCommand } from '../src/adapters/out/process/run-command.js';
import { RobotjsInputInjector } from '../src/adapters/out/robotjs/robotjs-input-injector.js';
import { TerminalPrompt } from '../src/adapters/out/terminal/terminal-prompt.js';
import { Win32ProcessTree } from '../src/adapters/out/win32/win32-process-tree.js';
import { Win32WindowSystem } from '../src/adapters/out/win32/win32-window-system.js';
import type { Clock } from '../src/application/ports/out/clock.js';
import type { EventLoop } from '../src/application/ports/out/event-loop.js';
import { ConfigStoreError, type ConfigStore } from '../src/application/ports/out/config-store.js';
import type { HostCheck } from '../src/application/ports/out/host-check.js';
import type { InputInjector } from '../src/application/ports/out/input-injector.js';
import { PortUnavailableError, type PortListener } from '../src/application/ports/out/listener.js';
import type { OperatorPrompt } from '../src/application/ports/out/operator-prompt.js';
import type { ProcessRunner } from '../src/application/ports/out/process-runner.js';
import type { ProcessTree } from '../src/application/ports/out/process-tree.js';
import type { SpeechEventBus } from '../src/application/ports/out/speech-event-bus.js';
import type { WindowSystem } from '../src/application/ports/out/window-system.js';
import { CaptureState } from '../src/domain/capture-state.js';
import { DEFAULT_CONFIG } from '../src/domain/config/index.js';
import type { SpeechEvent } from '../src/domain/speech-event.js';
import {
  FakeClock,
  FakeEventLoop,
  FakeHostCheck,
  FakePortListener,
  FakeProcessRunner,
  FakeProcessTree,
  FakeWindowSystem,
  MemoryConfigStore,
  MemoryLogger,
  RecordingInputInjector,
  ScriptedPrompt,
  settle,
  windowId,
} from './fakes.js';
import { fakeWin32 } from './fake-win32.js';
import { busyPort, eventually, freePort } from './helpers.js';

const session: SpeechEvent = { type: 'session', session: {} as never };
const clear: SpeechEvent = { type: 'clear' };

describe.each<[string, () => SpeechEventBus]>([
  ['InProcessEventBus', () => new InProcessEventBus()],
])('SpeechEventBus contract: %s', (_name, setup) => {
  it('delivers every event published after the subscription, in publish order', () => {
    const bus = setup();
    const seen: string[] = [];
    bus.publish(session);
    bus.subscribe((event) => seen.push(event.type));
    bus.publish(clear);
    bus.publish(session);
    bus.publish(clear);
    expect(seen).toEqual(['clear', 'session', 'clear']);
  });

  it('has delivered the event when publish returns', () => {
    const bus = setup();
    const seen: string[] = [];
    bus.subscribe((event) => seen.push(event.type));
    bus.publish(clear);
    expect(seen).toEqual(['clear']);
  });

  it('delivers nothing after unsubscribe', () => {
    const bus = setup();
    const seen: string[] = [];
    const unsubscribe = bus.subscribe((event) => seen.push(event.type));
    unsubscribe();
    bus.publish(clear);
    expect(seen).toEqual([]);
  });

  it('delivers nothing to a listener another one removed during the same event', () => {
    const bus = setup();
    const seen: string[] = [];
    bus.subscribe(() => unsubscribe());
    const unsubscribe = bus.subscribe((event) => seen.push(event.type));
    bus.publish(clear);
    expect(seen).toEqual([]);
  });

  it('delivers to the other listeners when one throws, and publish returns', () => {
    const bus = setup();
    const seen: string[] = [];
    bus.subscribe(() => {
      throw new Error('boom');
    });
    bus.subscribe((event) => seen.push(event.type));
    expect(() => bus.publish(clear)).not.toThrow();
    expect(seen).toEqual(['clear']);
  });

  it('delivers only later events to a listener added during an event', () => {
    const bus = setup();
    const seen: string[] = [];
    let added = false;
    bus.subscribe(() => {
      if (!added) bus.subscribe((event) => seen.push(event.type));
      added = true;
    });
    bus.publish(session);
    bus.publish(clear);
    expect(seen).toEqual(['clear']);
  });
});

interface ClockSubject {
  clock: Clock;
  advance: (ms: number) => Promise<unknown>;
}

describe.each<[string, () => ClockSubject]>([
  [
    'SystemClock',
    () => {
      vi.useFakeTimers();
      onTestFinished(() => void vi.useRealTimers());
      return { clock: new SystemClock(), advance: (ms) => vi.advanceTimersByTimeAsync(ms) };
    },
  ],
  [
    'FakeClock',
    () => {
      const clock = new FakeClock();
      return { clock, advance: (ms) => clock.advance(ms) };
    },
  ],
])('Clock contract: %s', (_name, setup) => {
  it('ends a sleep when its time has passed, not before', async () => {
    const { clock, advance } = setup();
    const start = clock.now().getTime();
    let wokeAt: number | undefined;
    void clock.sleep(100).then(() => (wokeAt = clock.now().getTime() - start));
    await advance(99);
    expect(wokeAt).toBeUndefined();
    await advance(1);
    expect(wokeAt).toBe(100);
  });

  it('ends sleeps in the order of their time', async () => {
    const { clock, advance } = setup();
    const ended: string[] = [];
    void clock.sleep(20).then(() => ended.push('late'));
    void clock.sleep(10).then(() => ended.push('early'));
    await advance(20);
    expect(ended).toEqual(['early', 'late']);
  });

  it('rejects at once with the reason when the signal aborts, or already has', async () => {
    const { clock } = setup();
    const controller = new AbortController();
    const sleeping = clock.sleep(100, controller.signal);
    const reason = new Error('stopped');
    controller.abort(reason);
    // No time passes here.
    await expect(sleeping).rejects.toBe(reason);
    await expect(clock.sleep(100, controller.signal)).rejects.toBe(reason);
  });
});

describe.each<[string, () => EventLoop]>([
  ['NodeEventLoop', () => new NodeEventLoop()],
  ['FakeEventLoop', () => new FakeEventLoop()],
])('EventLoop contract: %s', (_name, setup) => {
  it('lets other work that is due run before the turn is over', async () => {
    let ran = false;
    setImmediate(() => (ran = true));
    await setup().turn();
    expect(ran).toBe(true);
  });
});

describe.each<[string, () => Promise<ConfigStore>]>([
  [
    'FsConfigStore',
    async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sr-store-contract-'));
      onTestFinished(() => fs.rm(dir, { recursive: true, force: true }));
      return new FsConfigStore(path.join(dir, 'config.json'));
    },
  ],
  ['MemoryConfigStore', () => Promise.resolve(new MemoryConfigStore())],
])('ConfigStore contract: %s', (_name, setup) => {
  it('loads undefined before the first save', async () => {
    const store = await setup();
    await expect(store.load()).resolves.toBeUndefined();
  });

  it('loads what was saved last', async () => {
    const store = await setup();
    await store.save({ tcp: { port: 1 }, log: { level: 'debug' } });
    await store.save({ tcp: { port: 2 } });
    await expect(store.load()).resolves.toStrictEqual({ tcp: { port: 2 } });
  });

  it('keeps no tie to the saved or the loaded object', async () => {
    const store = await setup();
    const file = { tcp: { port: 1 } };
    await store.save(file);
    file.tcp.port = 2;
    const loaded = (await store.load()) as typeof file;
    expect(loaded.tcp.port).toBe(1);
    loaded.tcp.port = 3;
    await expect(store.load()).resolves.toStrictEqual({ tcp: { port: 1 } });
  });
});

describe.each<[string, () => Promise<ConfigStore>]>([
  [
    'FsConfigStore',
    async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sr-store-contract-'));
      onTestFinished(() => fs.rm(dir, { recursive: true, force: true }));
      const location = path.join(dir, 'config.json');
      // A folder in the file's place can be neither read nor replaced, whoever runs the test.
      await fs.mkdir(location);
      return new FsConfigStore(location);
    },
  ],
  [
    'MemoryConfigStore',
    () =>
      Promise.resolve(Object.assign(new MemoryConfigStore(), { failLoad: true, failSave: true })),
  ],
])('ConfigStore contract, file out of reach: %s', (_name, setup) => {
  it.each<[string, (store: ConfigStore) => Promise<unknown>]>([
    ['read', (store) => store.load()],
    ['write', (store) => store.save({ tcp: { port: 1 } })],
  ])('rejects a %s with a ConfigStoreError that names the file', async (_call, run) => {
    const store = await setup();
    const error = await run(store).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConfigStoreError);
    expect((error as Error).message).toContain(store.location);
  });
});

const calls = (injector: InputInjector): [string, () => Promise<void>][] => [
  ['click', () => injector.click(1, 2, 'left')],
  ['keyDown', () => injector.keyDown('a')],
  ['keyTap', () => injector.keyTap('a')],
  ['keyUp', () => injector.keyUp('a')],
];

describe.each<[string, () => InputInjector]>([
  [
    // On a fake robot: nothing reaches this machine's keyboard and mouse.
    'RobotjsInputInjector',
    () =>
      new RobotjsInputInjector({
        moveMouse: () => undefined,
        mouseClick: () => undefined,
        keyToggle: () => undefined,
        keyTap: () => undefined,
      }),
  ],
  ['RecordingInputInjector', () => new RecordingInputInjector()],
])('InputInjector contract, input available: %s', (_name, setup) => {
  it('sends every call', async () => {
    const injector = setup();
    expect(injector.availability.available).toBe(true);
    expect(injector.unsupportedReason('a')).toBeUndefined();
    for (const [name, call] of calls(injector)) await expect(call(), name).resolves.toBeUndefined();
  });
});

describe.each<[string, () => InputInjector]>([
  ['DisabledInputInjector', () => new DisabledInputInjector('no robotjs')],
  [
    'RecordingInputInjector',
    () => {
      const injector = new RecordingInputInjector();
      injector.availability = { available: false, reason: 'no robotjs' };
      return injector;
    },
  ],
])('InputInjector contract, input off: %s', (_name, setup) => {
  it('rejects every call with the reason', async () => {
    const injector = setup();
    for (const [name, call] of calls(injector)) {
      await expect(call(), name).rejects.toThrow('no robotjs');
    }
  });
});

interface RunnerSubject {
  /** Its program accepts connections on `port` until it ends. */
  listening: () => ProcessRunner;
  /** Its program ends by itself with exit code 3. */
  ending: () => ProcessRunner;
  /** Its program can't be started. */
  missing: () => ProcessRunner;
  /** Its preparation runs until it is aborted. */
  preparing: () => ProcessRunner;
}

/** The production runner with this script as its program. */
const nodeRunner = (script: (port: number, host: string) => string) =>
  programRunner(({ port, host }) =>
    Promise.resolve({ command: process.execPath, args: ['-e', script(port, host)] }),
  );

const programRunner = (prepare: Prepare) =>
  childProcessRunner({ prepare, output: new MemoryLogger(), trees: new ProcessTrees() });

function fakeRunner(change: (runner: FakeProcessRunner) => void = () => undefined) {
  const runner = new FakeProcessRunner();
  change(runner);
  return runner;
}

describe.each<[string, RunnerSubject]>([
  [
    'childProcessRunner',
    {
      listening: () =>
        nodeRunner((port, host) => `require('node:net').createServer().listen(${port}, '${host}')`),
      ending: () => nodeRunner(() => 'process.exit(3)'),
      missing: () =>
        programRunner(() => Promise.resolve({ command: 'sr-no-such-program', args: [] })),
      preparing: () =>
        programRunner(async (_settings, signal) => {
          const install = runCommand(new MemoryLogger(), new ProcessTrees());
          await install(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { signal });
          throw new Error('the program ended by itself');
        }),
    },
  ],
  [
    'FakeProcessRunner',
    {
      listening: () => fakeRunner(),
      ending: () => fakeRunner((r) => (r.onSpawn = (process) => process.end({ code: 3 }))),
      missing: () =>
        fakeRunner((r) => (r.onSpawn = (process) => process.end({ failure: 'spawn ENOENT' }))),
      preparing: () => fakeRunner((r) => void (r.hold = new Promise(() => undefined))),
    },
  ],
])('ProcessRunner contract: %s', (_name, subject) => {
  async function spawnOn(runner: ProcessRunner, port: number) {
    const spawn = await runner.prepare({ port, version: '1' }, new AbortController().signal);
    const child = spawn();
    onTestFinished(async () => void (await child.kill()));
    return child;
  }

  it('runs a process until it is killed; killing it again does nothing', async () => {
    const child = await spawnOn(subject.listening(), await freePort());
    expect(child.pid).toEqual(expect.any(Number));

    await expect(child.kill()).resolves.toBe('ended');

    const exit = await child.exited;
    expect(exit.failure).toBeUndefined();
    await expect(child.kill()).resolves.toBe('ended');
    await expect(child.exited).resolves.toBe(exit);
  });

  it('tells whether the program accepts connections', async () => {
    const runner = subject.listening();
    const port = await freePort();
    await expect(runner.portOpen(port)).resolves.toBe(false);
    const child = await spawnOn(runner, port);
    await eventually(
      () => runner.portOpen(port),
      (open) => open,
    );
    await child.kill();
    await expect(runner.portOpen(port)).resolves.toBe(false);
  });

  it('reports the exit code of a process that ended by itself; killing it is harmless', async () => {
    const runner = subject.ending();
    const port = await freePort();
    const child = await spawnOn(runner, port);
    await expect(child.exited).resolves.toEqual({ code: 3, signal: null });
    await expect(runner.portOpen(port)).resolves.toBe(false);
    await expect(child.kill()).resolves.toBe('ended');
  });

  it('reports why a process never started, and has no pid for it', async () => {
    const child = await spawnOn(subject.missing(), await freePort());
    await expect(child.exited).resolves.toEqual({
      code: null,
      signal: null,
      failure: expect.stringContaining('ENOENT') as string,
    });
    expect(child.pid).toBeNull();
    await expect(child.kill()).resolves.toBe('ended');
  });

  it('settles a preparation that is aborted', async () => {
    const controller = new AbortController();
    const preparing = settle(
      subject.preparing().prepare({ port: 1, version: '1' }, controller.signal),
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(preparing.done).toBe(false);
    controller.abort(new Error('stopped'));
    await eventually(
      () => preparing.done,
      (done) => done,
    );
  });
});

interface ListenerSubject {
  listener: PortListener;
  /** A port something else listens on. */
  busy: number;
  free: number;
}

describe.each<[string, () => Promise<ListenerSubject>]>([
  [
    'TcpListener',
    async () => {
      const clock = new SystemClock();
      const tcp = new TcpListener(
        { record: () => undefined },
        new CaptureState(() => clock.now()),
        new MemoryLogger(),
        clock,
      );
      onTestFinished(() => tcp.stop());
      const settings = { ...DEFAULT_CONFIG.tcp, host: '127.0.0.1' };
      return {
        // As the composition root wires it (composition/tcp.ts).
        listener: { start: (port) => tcp.start({ ...settings, port }), stop: () => tcp.stop() },
        busy: await busyPort(),
        free: await freePort(),
      };
    },
  ],
  [
    'FakePortListener',
    () => Promise.resolve({ listener: new FakePortListener([6000]), busy: 6000, free: 6001 }),
  ],
])('PortListener contract: %s', (_name, setup) => {
  it('resolves with the bound port, also for port 0 (any free port)', async () => {
    const { listener, free } = await setup();
    await expect(listener.start(free)).resolves.toBe(free);
    await listener.stop();
    expect(await listener.start(0)).toBeGreaterThan(0);
  });

  it('rejects a busy port, naming it, and can start on another one then', async () => {
    const { listener, busy, free } = await setup();
    const error = await listener.start(busy).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PortUnavailableError);
    expect(error).toMatchObject({
      port: busy,
      reason: 'in-use',
      message: expect.stringContaining(`:${busy}`) as string,
    });
    await expect(listener.start(free)).resolves.toBe(free);
  });

  it('frees its port on stop; stopping again, or before a start, does nothing', async () => {
    const { listener, free } = await setup();
    await expect(listener.stop()).resolves.toBeUndefined();
    await listener.start(free);
    await listener.stop();
    await expect(listener.stop()).resolves.toBeUndefined();
    await expect(listener.start(free)).resolves.toBe(free);
  });
});

/** Two windows, the editor in front of the page. */
const EDITOR = { pid: 20, title: 'Editor' };
const PAGE = { pid: 10, title: 'Page - Chromium' };

interface WindowSubject {
  windows: WindowSystem;
  /** From now on, the system refuses to bring a window to the front. */
  refuse: () => void;
}

describe.each<[string, () => WindowSubject]>([
  [
    // On a fake desktop: no window of this machine moves.
    'Win32WindowSystem',
    () => {
      const { win32, rules, setForegroundWindow } = fakeWin32(
        [
          { hwnd: 1, thread: 5, ...EDITOR },
          { hwnd: 2, thread: 6, ...PAGE },
        ],
        [],
      );
      setForegroundWindow(1);
      return { windows: new Win32WindowSystem(win32), refuse: () => (rules.never = true) };
    },
  ],
  [
    'FakeWindowSystem',
    () => {
      const windows = new FakeWindowSystem();
      windows.addWindow(EDITOR.pid, EDITOR.title);
      windows.addWindow(PAGE.pid, PAGE.title);
      return { windows, refuse: () => (windows.refuse = true) };
    },
  ],
])('WindowSystem contract, windows available: %s', (_name, setup) => {
  it('lists the windows front to back and tells the one in front', async () => {
    const { windows } = setup();
    expect(windows.availability.available).toBe(true);
    await expect(windows.topLevelWindows()).resolves.toMatchObject([EDITOR, PAGE]);
    await expect(windows.foregroundWindow()).resolves.toEqual(EDITOR);
  });

  it('brings a window to the front, and answers true for one that is there', async () => {
    const { windows } = setup();
    const [, page] = await windows.topLevelWindows();
    await expect(windows.bringToFront(page!)).resolves.toBe(true);
    await expect(windows.foregroundWindow()).resolves.toEqual(PAGE);
    await expect(windows.bringToFront(page!)).resolves.toBe(true);
  });

  it('answers false when the window is not in front afterwards', async () => {
    const { windows, refuse } = setup();
    const [, page] = await windows.topLevelWindows();
    refuse();
    await expect(windows.bringToFront(page!)).resolves.toBe(false);
    await expect(windows.foregroundWindow()).resolves.toEqual(EDITOR);
  });

  it('settles a focus without waiting for I/O', async () => {
    const { windows } = setup();
    const [, page] = await windows.topLevelWindows();
    const focus = settle(windows.bringToFront(page!));
    // Microtasks only: no event of the network or a timer can come in between.
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(focus.value).toBe(true);
  });
});

describe.each<[string, () => WindowSystem]>([
  ['DisabledWindowSystem', () => new DisabledWindowSystem('only on Windows')],
  [
    'FakeWindowSystem',
    () => {
      const windows = new FakeWindowSystem();
      windows.addWindow(PAGE.pid, PAGE.title);
      windows.availability = { available: false, reason: 'only on Windows' };
      return windows;
    },
  ],
])('WindowSystem contract, windows off: %s', (_name, setup) => {
  it('knows no foreground window and rejects everything else with the reason', async () => {
    const windows = setup();
    expect(windows.availability).toEqual({ available: false, reason: 'only on Windows' });
    await expect(windows.foregroundWindow()).resolves.toBeUndefined();
    await expect(windows.topLevelWindows()).rejects.toThrow('only on Windows');
    await expect(windows.bringToFront({ id: windowId(1), ...PAGE })).rejects.toThrow(
      'only on Windows',
    );
  });
});

describe.each<[string, (parents: [child: number, parent: number][]) => ProcessTree]>([
  [
    'Win32ProcessTree',
    (parents) =>
      new Win32ProcessTree({
        processes: () => parents.map(([pid, parentPid]) => ({ pid, parentPid })),
      }),
  ],
  ['FakeProcessTree', (parents) => new FakeProcessTree(parents)],
])('ProcessTree contract: %s', (_name, setup) => {
  const treeOf = async (tree: ProcessTree, pid: number) =>
    [...(await tree.treeOf(pid))].sort((a, b) => a - b);

  it('holds the root and every process below it, in whatever order they are listed', async () => {
    const tree = setup([
      [12, 11],
      [11, 10],
      [13, 10],
      [10, 1],
      [20, 1],
      [21, 20],
    ]);
    await expect(treeOf(tree, 10)).resolves.toEqual([10, 11, 12, 13]);
    await expect(treeOf(tree, 12)).resolves.toEqual([12]);
  });

  it('holds only the root for a process nobody knows', async () => {
    await expect(treeOf(setup([[11, 10]]), 99)).resolves.toEqual([99]);
  });

  it('ends for processes that are their own ancestors (a reused pid)', async () => {
    const tree = setup([
      [0, 0],
      [10, 11],
      [11, 10],
    ]);
    await expect(treeOf(tree, 0)).resolves.toEqual([0]);
    await expect(treeOf(tree, 10)).resolves.toEqual([10, 11]);
  });
});

describe.each<[string, () => HostCheck]>([
  ['ListenHostCheck', () => new ListenHostCheck()],
  ['FakeHostCheck', () => new FakeHostCheck(['203.0.113.9'])],
])('HostCheck contract: %s', (_name, setup) => {
  it('says what is wrong with a host this machine cannot listen on, nothing for one it can', async () => {
    const check = setup();
    await expect(check.cannotListen('127.0.0.1')).resolves.toBeUndefined();
    await expect(check.cannotListen('203.0.113.9')).resolves.toMatch(
      /^Cannot listen on 203\.0\.113\.9:0/,
    );
  });
});

/** A prompt with a person who answers each question with the next of `lines`. */
describe.each<[string, (lines: string[]) => OperatorPrompt]>([
  [
    'TerminalPrompt',
    (lines) => {
      const input = new PassThrough();
      const output = new PassThrough();
      const answers = [...lines];
      output.on('data', (chunk: Buffer) => {
        if (chunk.toString().includes('Enter to quit')) {
          input.write(`${answers.shift() ?? ''}\n`);
        }
      });
      return new TerminalPrompt({
        input,
        output,
        flush: () => Promise.resolve(),
        warn: () => undefined,
        terminal: false,
      });
    },
  ],
  [
    'ScriptedPrompt',
    (lines) => new ScriptedPrompt(lines.map((line) => (line === '' ? undefined : Number(line)))),
  ],
])('OperatorPrompt contract: %s', (_name, setup) => {
  it('resolves with each answer, its range unchecked, and with undefined once the person quits', async () => {
    const prompt = setup(['70000', '0', '6002', '']);
    await expect(prompt.askForPort(4449)).resolves.toBe(70000);
    await expect(prompt.askForPort(4449)).resolves.toBe(0);
    await expect(prompt.askForPort(4449)).resolves.toBe(6002);
    await expect(prompt.askForPort(4449)).resolves.toBeUndefined();
  });
});
