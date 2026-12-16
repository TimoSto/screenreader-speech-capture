import type { HostCheck } from '../src/application/ports/out/host-check.js';
import type { MouseButton } from '../src/domain/native-input.js';
import type { InputInjector } from '../src/application/ports/out/input-injector.js';
import { ConfigStoreError, type ConfigStore } from '../src/application/ports/out/config-store.js';
import type { Logger } from '../src/application/ports/out/logger.js';
import { PortUnavailableError, type PortListener } from '../src/application/ports/out/listener.js';
import type { OperatorPrompt } from '../src/application/ports/out/operator-prompt.js';
import type { SpeechEventBus } from '../src/application/ports/out/speech-event-bus.js';
import type { Clock } from '../src/application/ports/out/clock.js';
import type { EventLoop } from '../src/application/ports/out/event-loop.js';
import type {
  KillOutcome,
  ProcessExit,
  ProcessRunner,
} from '../src/application/ports/out/process-runner.js';
import type { ProcessSupervisor } from '../src/application/contracts/process-supervisor.js';
import type { ServiceState, ServiceStatus } from '../src/domain/child-service.js';
import { SpeechLog } from '../src/domain/speech-log.js';
import type { SpeechEvent, SpeechListener } from '../src/domain/speech-event.js';
import type { ConfigPatch } from '../src/domain/config/index.js';
import type { ProcessTree } from '../src/application/ports/out/process-tree.js';
import type {
  AppWindow,
  WindowId,
  WindowSystem,
} from '../src/application/ports/out/window-system.js';
import type { Availability } from '../src/domain/availability.js';
import type { ForegroundWindow } from '../src/domain/native-input.js';

/** Logger that keeps its messages, as `"<level> <message>"`. */
export class MemoryLogger implements Logger {
  readonly lines: string[] = [];
  error = (message: string) => void this.lines.push(`error ${message}`);
  warn = (message: string) => void this.lines.push(`warn ${message}`);
  info = (message: string) => void this.lines.push(`info ${message}`);
  debug = (message: string) => void this.lines.push(`debug ${message}`);
}

/**
 * Config store in memory. Like a file, it keeps a copy of what it is given. `failSave` makes the next
 * saves fail.
 */
export class MemoryConfigStore implements ConfigStore {
  readonly location = 'memory:config.json';
  saved: ConfigPatch | undefined;
  failSave = false;
  failLoad = false;

  readonly #initial: unknown;

  constructor(initial: unknown = undefined) {
    this.#initial = initial;
  }

  load(): Promise<unknown> {
    if (this.failLoad) {
      return Promise.reject(
        new ConfigStoreError(`Cannot read the config file ${this.location}: locked`),
      );
    }
    return Promise.resolve(structuredClone(this.saved ?? this.#initial));
  }

  save(file: ConfigPatch): Promise<void> {
    if (this.failSave) {
      return Promise.reject(
        new ConfigStoreError(`Cannot write the config file ${this.location}: disk full`),
      );
    }
    this.saved = structuredClone(file);
    return Promise.resolve();
  }
}

/**
 * An event bus that delivers late: `publish` only queues, `flush()` delivers in publish order to
 * the listeners that were subscribed at publish time and still are. It breaks the `SpeechEventBus`
 * contract (delivery before `publish` returns): only for testing that `followLog` holds up anyway.
 */
export class DeferredEventBus implements SpeechEventBus {
  readonly #listeners = new Set<SpeechListener>();
  #queue: { event: SpeechEvent; to: SpeechListener[] }[] = [];

  publish(event: SpeechEvent): void {
    this.#queue.push({ event, to: [...this.#listeners] });
  }

  subscribe(listener: SpeechListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Delivers everything queued so far. */
  flush(): void {
    const queue = this.#queue;
    this.#queue = [];
    for (const { event, to } of queue) {
      for (const listener of to) if (this.#listeners.has(listener)) listener(event);
    }
  }
}

/** Injector that records what it was asked to do, as `"click left 1,2"`, `"down insert"`, … */
export class RecordingInputInjector implements InputInjector {
  availability: Availability = { available: true, backend: 'fake' };
  readonly calls: string[] = [];
  /** Makes `keyTap` of this key fail. */
  failOn: string | undefined;
  /** Keys this injector can't send. */
  readonly unsupported = new Set<string>();

  unsupportedReason(key: string): string | undefined {
    return this.unsupported.has(key) ? `no ${key} here` : undefined;
  }

  click(x: number, y: number, button: MouseButton): Promise<void> {
    return this.#record(`click ${button} ${x},${y}`);
  }

  keyDown(key: string): Promise<void> {
    return this.#record(`down ${key}`);
  }

  keyUp(key: string): Promise<void> {
    return this.#record(`up ${key}`);
  }

  keyTap(key: string): Promise<void> {
    if (key === this.failOn) return Promise.reject(new Error(`cannot tap ${key}`));
    return this.#record(`tap ${key}`);
  }

  #record(call: string): Promise<void> {
    if (!this.availability.available) return Promise.reject(new Error(this.availability.reason));
    this.calls.push(call);
    return Promise.resolve();
  }
}

/** A window id for a test. */
export const windowId = (n: number): WindowId => n as WindowId;

/** A process tree from a child → parent table. */
export class FakeProcessTree implements ProcessTree {
  /** Child pid → parent pid. */
  parents: Map<number, number>;

  constructor(parents: Iterable<[number, number]> = []) {
    this.parents = new Map(parents);
  }

  treeOf(rootPid: number): Promise<Set<number>> {
    const tree = new Set([rootPid]);
    for (let grew = true; grew;) {
      grew = false;
      for (const [child, parent] of this.parents) {
        if (tree.has(parent) && !tree.has(child)) {
          tree.add(child);
          grew = true;
        }
      }
    }
    return Promise.resolve(tree);
  }
}

/**
 * A window system with scripted windows (front to back). `bringToFront` moves the
 * window to the front and reports success unless `refuse` is set. The first window is the
 * foreground window. With an `availability` that is off, it answers like `DisabledWindowSystem`.
 */
export class FakeWindowSystem implements WindowSystem {
  availability: Availability = { available: true, backend: 'fake' };
  windows: AppWindow[] = [];
  refuse = false;
  readonly focused: AppWindow[] = [];

  foregroundWindow(): Promise<ForegroundWindow | null | undefined> {
    if (!this.availability.available) return Promise.resolve(undefined);
    const [front] = this.windows;
    return Promise.resolve(front ? { pid: front.pid, title: front.title } : null);
  }

  topLevelWindows(): Promise<AppWindow[]> {
    if (!this.availability.available) return Promise.reject(new Error(this.availability.reason));
    return Promise.resolve([...this.windows]);
  }

  bringToFront(window: AppWindow): Promise<boolean> {
    if (!this.availability.available) return Promise.reject(new Error(this.availability.reason));
    if (this.refuse) return Promise.resolve(false);
    this.focused.push(window);
    this.windows = [window, ...this.windows.filter((w) => w !== window)];
    return Promise.resolve(true);
  }

  /** Adds a window owned by `pid`, behind the others. */
  addWindow(pid: number, title: string): AppWindow {
    const window = { id: windowId(this.windows.length + 1), pid, title };
    this.windows.push(window);
    return window;
  }
}

/** Lets everything that is due without time passing run: microtasks and `setImmediate`. */
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Virtual time: a `sleep` ends only when the test moves the clock past it with `advance`. */
export class FakeClock implements Clock {
  #now: number;
  /** Pending sleeps, in the order they were started. */
  readonly #timers = new Set<{ at: number; fire: () => void }>();

  constructor(start = new Date(0)) {
    this.#now = start.getTime();
  }

  now(): Date {
    return new Date(this.#now);
  }

  sleep(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(signal.reason as Error);
        return;
      }
      const onAbort = () => {
        this.#timers.delete(timer);
        reject(signal!.reason as Error);
      };
      const timer = {
        at: this.#now + ms,
        fire: () => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        },
      };
      this.#timers.add(timer);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  /**
   * Moves the time on by `ms`, ending the sleeps due by then in the order of their time, and lets
   * what each one wakes run before the next.
   */
  async advance(ms: number): Promise<void> {
    const target = this.#now + ms;
    for (;;) {
      await flush();
      // A stable sort: sleeps due at the same time end in the order they were started.
      const [due] = [...this.#timers].filter((t) => t.at <= target).sort((a, b) => a.at - b.at);
      if (!due) break;
      this.#timers.delete(due);
      this.#now = Math.max(this.#now, due.at);
      due.fire();
    }
    this.#now = target;
  }
}

/** A speech log that publishes its changes on `events`, as the composition root wires it. */
export function speechLog(events: SpeechEventBus, maxEntries = 100, runStartedAt = 1): SpeechLog {
  return new SpeechLog(maxEntries, runStartedAt, (event) => events.publish(event));
}

/** Resolves when `signal` aborts (at once if it already has), never rejects. */
function aborted(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) resolve();
    else signal.addEventListener('abort', () => resolve(), { once: true });
  });
}

/** A supervisor that records its calls; `start` settles when `settle()` is called. */
export class FakeProcessSupervisor implements ProcessSupervisor {
  readonly calls: string[] = [];
  state: ServiceState = 'stopped';
  processId: number | null = null;
  failStop = false;
  #settle: (() => void)[] = [];

  start(): Promise<void> {
    this.calls.push('start');
    return new Promise((resolve) => this.#settle.push(resolve));
  }

  stop(): Promise<void> {
    this.calls.push('stop');
    return this.failStop ? Promise.reject(new Error('cannot stop')) : Promise.resolve();
  }

  status(): ServiceStatus {
    return {
      state: this.state,
      version: '1',
      port: 3000,
      restarts: 0,
      exitCode: null,
      lastError: null,
    };
  }

  pid(): number | null {
    return this.processId;
  }

  settle(): void {
    for (const resolve of this.#settle.splice(0)) resolve();
  }
}

/** Can listen on every host but the bad ones, and records what it was asked. */
export class FakeHostCheck implements HostCheck {
  readonly checked: string[] = [];
  constructor(bad: string[] = []) {
    this.bad = bad;
  }
  readonly bad: string[];
  cannotListen(host: string) {
    this.checked.push(host);
    return Promise.resolve(this.bad.includes(host) ? `Cannot listen on ${host}:0` : undefined);
  }
}

/** What {@link FakePortListener} listens on for port 0 (any free port). */
const ANY_FREE_PORT = 50_000;

/** Listens on any port but the busy and the denied ones. `failure` makes the next starts fail. */
export class FakePortListener implements PortListener {
  readonly tried: number[] = [];
  listening: number | undefined;
  failure: Error | undefined;

  readonly #busy: number[];
  readonly #denied: number[];

  constructor(busy: number[] = [], denied: number[] = []) {
    this.#busy = busy;
    this.#denied = denied;
  }

  start(port: number): Promise<number> {
    this.tried.push(port);
    if (this.failure) return Promise.reject(this.failure);
    const reason = this.#busy.includes(port)
      ? 'in-use'
      : this.#denied.includes(port)
        ? 'denied'
        : undefined;
    if (reason !== undefined) {
      return Promise.reject(
        new PortUnavailableError(
          `Cannot listen on :${port}: ${reason === 'in-use' ? 'in use' : reason}`,
          port,
          reason,
        ),
      );
    }
    this.listening = port === 0 ? ANY_FREE_PORT : port;
    return Promise.resolve(this.listening);
  }

  stop(): Promise<void> {
    this.listening = undefined;
    return Promise.resolve();
  }
}

/** Answers with `answers` in turn, then quits. */
export class ScriptedPrompt implements OperatorPrompt {
  /** The port each question was about. */
  readonly asked: number[] = [];

  readonly #answers: (number | undefined)[];

  constructor(answers: (number | undefined)[]) {
    this.#answers = answers;
  }

  askForPort(failedPort: number): Promise<number | undefined> {
    this.asked.push(failedPort);
    return Promise.resolve(this.#answers.shift());
  }
}

/** A process of {@link FakeProcessRunner}: runs until the test ends it, or it is killed. */
export class FakeProcess {
  kills = 0;
  /** `kill` resolves only once this does, if set. */
  holdKill: Promise<void> | undefined;
  /** It can't be killed: `kill` gives up and the process runs on. */
  stuck = false;
  ended = false;
  pid: number | null;
  readonly exited: Promise<ProcessExit>;
  #exit!: (exit: ProcessExit) => void;

  constructor(pid: number | null) {
    this.pid = pid;
    this.exited = new Promise((resolve) => (this.#exit = resolve));
  }

  /** With a `failure`, it never started: it has no pid then. */
  end(exit: Partial<ProcessExit> = {}): void {
    this.ended = true;
    if (exit.failure !== undefined) this.pid = null;
    this.#exit({ code: null, signal: null, ...exit });
  }

  async kill(): Promise<KillOutcome> {
    this.kills++;
    if (!this.stuck) this.end({ signal: 'SIGKILL' });
    await this.holdKill;
    return this.stuck ? 'gave-up' : 'ended';
  }
}

/** A runner whose processes open their port at once, unless `opensPort` is off. */
export class FakeProcessRunner implements ProcessRunner {
  readonly processes: FakeProcess[] = [];
  /** The signal of each preparation. */
  readonly prepared: AbortSignal[] = [];
  /** Something else holds the port. */
  portHeld = false;
  opensPort = true;
  failPrepare: Error | undefined;
  failSpawn: Error | undefined;
  /** Preparations wait for this, if set. */
  hold: Promise<void> | undefined;
  /** After an abort, the preparation is still ending what it runs until this settles. */
  winddown: Promise<void> | undefined;
  /** What every new process does at once. */
  onSpawn: ((process: FakeProcess) => void) | undefined;

  async prepare(_settings: unknown, signal: AbortSignal): Promise<() => FakeProcess> {
    this.prepared.push(signal);
    // The port's contract: a preparation settles when it is aborted (the real one rejects).
    await Promise.race([this.hold, aborted(signal)]);
    if (signal.aborted) await this.winddown;
    signal.throwIfAborted();
    if (this.failPrepare) throw this.failPrepare;
    return () => {
      if (this.failSpawn) throw this.failSpawn;
      const process = new FakeProcess(100 + this.processes.length);
      this.processes.push(process);
      this.onSpawn?.(process);
      return process;
    };
  }

  portOpen(): Promise<boolean> {
    const running = this.processes.at(-1);
    return Promise.resolve(
      this.portHeld || (this.opensPort && running !== undefined && !running.ended),
    );
  }
}

/** What a promise has settled with so far, without letting a rejection go unhandled. */
export function settle<T>(promise: Promise<T>) {
  const result: { value?: T; error?: unknown; done: boolean } = { done: false };
  promise.then(
    (value) => Object.assign(result, { value, done: true }),
    (error: unknown) => Object.assign(result, { error, done: true }),
  );
  return result;
}

/** Real turns of the event loop, until `hold()`: then they end only with `resume()`. */
export class FakeEventLoop implements EventLoop {
  /** How many turns were asked for. */
  turns = 0;
  #held: Promise<void> | undefined;
  #release: (() => void) | undefined;

  turn(): Promise<void> {
    this.turns++;
    return this.#held ?? flush();
  }

  hold(): void {
    this.#held = new Promise((resolve) => (this.#release = resolve));
  }

  resume(): void {
    this.#held = undefined;
    this.#release?.();
  }
}
