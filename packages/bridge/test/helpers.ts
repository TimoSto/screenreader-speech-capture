import net from 'node:net';
import { inspect } from 'node:util';
import { afterEach } from 'vitest';
import {
  DEFAULT_CONFIG,
  mergeConfig,
  mergePatch,
  validatePatch,
  type CheckedConfigPatch,
  type Config,
} from '../src/domain/config/index.js';
import type { Replacements, RuntimeOptions } from '../src/composition/options.js';
import type { Clock } from '../src/application/ports/out/clock.js';
import { SystemClock } from '../src/adapters/out/clock/system-clock.js';
import { startBridge, type Bridge } from '../src/main.js';
import type { LogSink } from '../src/adapters/out/log/bridge-log.js';
import { DisabledProcessTree } from '../src/adapters/out/input/disabled-process-tree.js';
import { DisabledWindowSystem } from '../src/adapters/out/input/disabled-window-system.js';
import { FakeProcessTree, MemoryConfigStore, RecordingInputInjector } from './fakes.js';

/** Free loopback ports, plus `patch`: what tests pass like flags. */
export function testOverrides(patch: unknown = {}): CheckedConfigPatch {
  return mergePatch(
    validatePatch({
      tcp: { port: 0 },
      http: { host: '127.0.0.1', port: 0 },
      // No real Playwright or MCP install in tests; service tests enable them with a fake launch.
      playwright: { enabled: false },
      mcp: { enabled: false },
    }),
    validatePatch(patch),
  );
}

/** Default config on free loopback ports, plus `patch`. */
export function testConfig(patch: unknown = {}): Config {
  return mergeConfig(DEFAULT_CONFIG, testOverrides(patch));
}

const bridges: Bridge[] = [];
const blockers: net.Server[] = [];

/**
 * The system clock moved back so its first `now()` is 1 ms after the epoch. A bridge started with
 * it counts `seq` from 1 (`seq` starts at the start time in ms), like the tests expect.
 */
export function epochClock(): Clock {
  let offset: number | undefined;
  return {
    now: () => {
      // One reading, so the first call is exactly 1 even across a millisecond boundary.
      const now = Date.now();
      offset ??= now - 1;
      return new Date(now - offset);
    },
    monotonic: () => new SystemClock().monotonic(),
    sleep: (ms, signal) => new SystemClock().sleep(ms, signal),
  };
}

afterEach(async () => {
  await Promise.all(bridges.splice(0).map((bridge) => bridge.stop()));
  await Promise.all(
    blockers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))),
  );
});

/**
 * Starts a bridge that is stopped after the test, with `patch` as flags and `store` (default:
 * an empty one) as the config file. Silent unless `sinks` are given. `seq` starts at 1 unless a
 * `clock` is given ({@link epochClock}). Input is recorded, never sent, unless an `inputInjector`
 * is given. The machine's windows can't be read, unless a `windowSystem` is given. Nobody answers
 * on the console unless a `prompt` is given. With `tcpPortFromStore`, no flag sets the TCP
 * settings: `tcp.port` comes from the `store` (or is 4449).
 */
export async function start(
  patch: unknown = {},
  options: { store?: MemoryConfigStore; tcpPortFromStore?: boolean } & Pick<
    Replacements,
    | 'sinks'
    | 'playwrightLaunch'
    | 'mcpLaunch'
    | 'clock'
    | 'inputInjector'
    | 'windowSystem'
    | 'processTree'
    | 'prompt'
  > &
    Pick<RuntimeOptions, 'ssePingMs' | 'uiDir'> = {},
): Promise<Bridge> {
  const { store, sinks, tcpPortFromStore = false, ssePingMs, uiDir, ...rest } = options;
  const { tcp, ...overrides } = testOverrides(patch);
  const bridge = await startBridge({
    version: '0.0.0-test',
    overrides: tcpPortFromStore ? overrides : { tcp, ...overrides },
    runtime: {
      // Nobody answers on the console unless a `prompt` is given.
      interactive: false,
      ...(ssePingMs === undefined ? {} : { ssePingMs }),
      ...(uiDir === undefined ? {} : { uiDir }),
    },
    replacements: {
      configStore: store ?? new MemoryConfigStore(),
      sinks: sinks ?? [],
      clock: epochClock(),
      ...rest,
      // Never the real injector: a test must not reach this machine's keyboard and mouse.
      inputInjector: rest.inputInjector ?? new RecordingInputInjector(),
      // Nor this machine's windows, which would differ between Windows and elsewhere.
      windowSystem: rest.windowSystem ?? new DisabledWindowSystem('off in tests'),
      processTree:
        rest.processTree ??
        (rest.windowSystem ? new FakeProcessTree() : new DisabledProcessTree('off in tests')),
    },
  });
  bridges.push(bridge);
  return bridge;
}

/** Connects like a socket voice, sends `chunks` and closes. */
export async function send(port: number, ...chunks: (string | Buffer)[]): Promise<void> {
  const socket = net.connect(port, '127.0.0.1');
  await new Promise<void>((resolve) => socket.once('connect', resolve));
  for (const chunk of chunks) socket.write(chunk);
  await new Promise<void>((resolve) => socket.end(resolve));
  await new Promise((resolve) => socket.once('close', resolve));
}

/**
 * Polls `read` every 10 ms until `ok`, and returns that value. Fails after `timeoutMs`, naming the
 * last value. The deadline stays below the `testTimeout` of the projects that use it, so its message
 * is the one a slow test shows.
 */
export async function eventually<T>(
  read: () => T | Promise<T>,
  ok: (value: T) => boolean,
  timeoutMs = 10_000,
): Promise<T> {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (ok(value)) return value;
    if (performance.now() >= deadline) {
      throw new Error(`eventually: not met within ${timeoutMs} ms, last value: ${inspect(value)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/**
 * `count` different loopback ports that were free a moment ago. Take all the ports of one bridge
 * with one call: a port closed before the next is chosen can be given out again.
 */
export async function freePorts(count: number): Promise<number[]> {
  const servers = Array.from({ length: count }, () => net.createServer());
  await Promise.all(
    servers.map((server) => new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))),
  );
  const ports = servers.map((server) => (server.address() as net.AddressInfo).port);
  await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))));
  return ports;
}

/** A loopback port that was free a moment ago. */
export async function freePort(): Promise<number> {
  const [port] = await freePorts(1);
  return port!;
}

/** Resolves with whether something accepts connections on `port`. */
export function accepts(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1');
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

/** A loopback port something else listens on, until the end of the test. */
export async function busyPort(): Promise<number> {
  const server = net.createServer();
  blockers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as net.AddressInfo).port;
}

/** The URL of `route` in the bridge's API. */
export const api = (bridge: Bridge, route: string) =>
  `http://127.0.0.1:${bridge.httpPort}/api/v1${route}`;

/** The body of an answer, taken to be a `T`. */
export async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

/** A request with `body` as JSON, if there is one. `headers` replace the ones that go with it. */
function request(
  method: string,
  bridge: Bridge,
  route: string,
  body: unknown,
  headers: Record<string, string>,
): Promise<Response> {
  return fetch(api(bridge, route), {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

export const post = (
  bridge: Bridge,
  route: string,
  body?: unknown,
  headers: Record<string, string> = {},
) => request('POST', bridge, route, body, headers);

export const put = (
  bridge: Bridge,
  route: string,
  body: unknown,
  headers: Record<string, string> = {},
) => request('PUT', bridge, route, body, headers);

/** Sinks that keep the lines of the bridge log, without colours; with `speech` like the file. */
export function captureLog({ speech = false } = {}): { lines: string[]; sinks: LogSink[] } {
  const lines: string[] = [];
  return { lines, sinks: [{ colour: false, speech, write: (line) => void lines.push(line) }] };
}

/** Resolves once `count` of the `lines` {@link captureLog} keeps contain `text`. */
export async function logged(lines: readonly string[], text: string, count = 1): Promise<void> {
  await eventually(
    () => lines.filter((line) => line.includes(text)),
    (found) => found.length >= count,
  );
}

/** How many of the `lines` contain `text`, for a test that waits for one more. */
export const countLogged = (lines: readonly string[], text: string) =>
  lines.filter((line) => line.includes(text)).length;
