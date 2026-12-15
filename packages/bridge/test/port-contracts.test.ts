// What the driven ports promise, run against the production adapter and against the fake the other
// tests use, so a fake can't be stricter or laxer than the bridge. A new promise of a port gets a
// test here.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { SystemClock } from '../src/adapters/out/clock/system-clock.js';
import { FsConfigStore } from '../src/adapters/out/fs-config/fs-config-store.js';
import { DisabledInputInjector } from '../src/adapters/out/input/disabled-input-injector.js';
import { InProcessEventBus } from '../src/adapters/out/memory/in-process-event-bus.js';
import { childProcessRunner } from '../src/adapters/out/process/child-process-runner.js';
import { ProcessTrees } from '../src/adapters/out/process/process-tree.js';
import { RobotjsInputInjector } from '../src/adapters/out/robotjs/robotjs-input-injector.js';
import type { Clock } from '../src/application/ports/out/clock.js';
import type { ConfigStore } from '../src/application/ports/out/config-store.js';
import type { InputInjector } from '../src/application/ports/out/input-injector.js';
import type { ProcessRunner } from '../src/application/ports/out/process-runner.js';
import type { SpeechEventBus } from '../src/application/ports/out/speech-event-bus.js';
import type { SpeechEvent } from '../src/domain/speech-event.js';
import {
  DeferredEventBus,
  FakeClock,
  FakeProcessRunner,
  MemoryConfigStore,
  MemoryLogger,
  RecordingInputInjector,
} from './fakes.js';

interface BusSubject {
  bus: SpeechEventBus;
  /** Delivers what the bus still holds back. */
  deliver: () => void;
}

const session: SpeechEvent = { type: 'session', session: {} as never };
const clear: SpeechEvent = { type: 'clear' };

describe.each<[string, () => BusSubject]>([
  ['InProcessEventBus', () => ({ bus: new InProcessEventBus(), deliver: () => undefined })],
  [
    'DeferredEventBus',
    () => {
      const bus = new DeferredEventBus();
      return { bus, deliver: () => bus.flush() };
    },
  ],
])('SpeechEventBus contract: %s', (_name, setup) => {
  it('delivers every event published after the subscription, in publish order', () => {
    const { bus, deliver } = setup();
    const seen: string[] = [];
    bus.publish(session);
    bus.subscribe((event) => seen.push(event.type));
    bus.publish(clear);
    bus.publish(session);
    bus.publish(clear);
    deliver();
    expect(seen).toEqual(['clear', 'session', 'clear']);
  });

  it('delivers nothing after unsubscribe', () => {
    const { bus, deliver } = setup();
    const seen: string[] = [];
    const unsubscribe = bus.subscribe((event) => seen.push(event.type));
    unsubscribe();
    bus.publish(clear);
    deliver();
    expect(seen).toEqual([]);
  });

  it('delivers nothing to a listener another one removed during the same event', () => {
    const { bus, deliver } = setup();
    const seen: string[] = [];
    bus.subscribe(() => unsubscribe());
    const unsubscribe = bus.subscribe((event) => seen.push(event.type));
    bus.publish(clear);
    deliver();
    expect(seen).toEqual([]);
  });

  it('delivers only later events to a listener added during an event', () => {
    const { bus, deliver } = setup();
    const seen: string[] = [];
    let added = false;
    bus.subscribe(() => {
      if (!added) bus.subscribe((event) => seen.push(event.type));
      added = true;
    });
    bus.publish(session);
    deliver();
    bus.publish(clear);
    deliver();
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

describe.each<[string, () => ProcessRunner]>([
  [
    'childProcessRunner',
    () =>
      childProcessRunner({
        prepare: () =>
          Promise.resolve({
            command: process.execPath,
            args: ['-e', 'setInterval(() => {}, 1000)'],
          }),
        output: new MemoryLogger(),
        trees: new ProcessTrees(),
      }),
  ],
  ['FakeProcessRunner', () => new FakeProcessRunner()],
])('ProcessRunner contract: %s', (_name, setup) => {
  it('runs a process until it is killed; killing it again does nothing', async () => {
    const spawn = await setup().prepare({ port: 1, version: '1' }, new AbortController().signal);
    const child = spawn();
    onTestFinished(() => child.kill());
    expect(child.pid).toEqual(expect.any(Number));

    await child.kill();

    const exit = await child.exited;
    expect(exit.failure).toBeUndefined();
    await expect(child.kill()).resolves.toBeUndefined();
    await expect(child.exited).resolves.toBe(exit);
  });
});
