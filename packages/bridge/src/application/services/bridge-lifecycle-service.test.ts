import { describe, expect, it } from 'vitest';
import { MemoryLogger } from '../../../test/fakes.js';
import { LifecycleState } from '../../domain/lifecycle-state.js';
import type { ServiceStatus } from '../../domain/child-service.js';
import { DEFAULT_CONFIG } from '../../domain/config/index.js';
import type { AppError } from '../../domain/errors.js';
import type { Status } from '../ports/in/get-status.js';
import type { HttpListener } from '../ports/out/listener.js';
import type { ReadyFacts } from '../ports/out/ready-report.js';
import { BridgeLifecycleService } from './bridge-lifecycle-service.js';

const STARTED_AT = new Date('2026-11-07T14:00:00.000Z');

const service: ServiceStatus = {
  state: 'running',
  version: '1',
  port: 3000,
  restarts: 0,
  exitCode: null,
  lastError: null,
};

const status: Status = {
  bridge: { version: '1', state: 'ready', startedAt: STARTED_AT },
  tcp: {
    listening: true,
    host: '127.0.0.1',
    port: 4449,
    encoding: 'utf-8',
    connections: [],
    lastSpeechAt: null,
  },
  buffer: { size: 0, maxEntries: 100, firstSeq: null, lastSeq: null },
  services: { playwright: service, mcp: { ...service, state: 'failed' } },
  session: { current: null, count: 0 },
  input: {
    native: { available: true, backend: 'fake' },
    focus: { available: false, reason: 'only on Windows' },
  },
};

type Part = 'tcp' | 'http' | 'services' | 'input';

interface Failures {
  start?: Part[];
  stop?: Part[];
}

/** Records the lifecycle calls in order, across all fakes. */
function setup(fail: Failures = {}) {
  const calls: string[] = [];
  const reported: ReadyFacts[] = [];
  let servicesStarted!: () => void;
  const logger = new MemoryLogger();
  const state = new LifecycleState();
  const run = (action: 'start' | 'stop', part: Part) => {
    calls.push(`${action} ${part}`);
    return fail[action]?.includes(part)
      ? Promise.reject(new Error(`${part} failed`))
      : Promise.resolve();
  };
  const tcp = {
    start: () => run('start', 'tcp').then(() => 4449),
    stop: () => run('stop', 'tcp'),
  };
  const http: HttpListener = {
    start: () => run('start', 'http').then(() => ({ port: 5151, webUi: 'failed' })),
    stop: () => run('stop', 'http'),
  };
  const lifecycle = new BridgeLifecycleService({
    state,
    tcp,
    http,
    childServices: {
      startEnabled: () => {
        calls.push('start services');
        return new Promise<void>((resolve) => (servicesStarted = resolve));
      },
      stopAll: () => run('stop', 'services'),
    },
    inputQueue: { drain: () => run('stop', 'input') },
    shutdown: {
      abort: (reason: AppError) =>
        void calls.push(`end requests ${reason.kind} while ${state.current()}`),
    },
    readyReport: { ready: (facts) => void reported.push(facts) },
    status: { status: () => status },
    config: { ...DEFAULT_CONFIG, mcp: { ...DEFAULT_CONFIG.mcp, enabled: false } },
    clock: { now: () => new Date(STARTED_AT.getTime() + 1600) },
    logger,
  });
  return {
    calls,
    logger,
    lifecycle,
    state,
    reported,
    servicesStarted: () => servicesStarted(),
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('BridgeLifecycleService', () => {
  it('starts TCP, then HTTP, then the child services', async () => {
    const { calls, lifecycle } = setup();
    await expect(lifecycle.start()).resolves.toEqual({ tcp: 4449, http: 5151 });
    expect(calls).toEqual(['start tcp', 'start http', 'start services']);
  });

  it('starts nothing else if the TCP listener fails', async () => {
    const { calls, lifecycle } = setup({ start: ['tcp'] });
    await expect(lifecycle.start()).rejects.toThrow('tcp failed');
    expect(calls).toEqual(['start tcp']);
  });

  it('stops the TCP listener again if HTTP fails', async () => {
    const { calls, lifecycle } = setup({ start: ['http'] });
    await expect(lifecycle.start()).rejects.toThrow('http failed');
    expect(calls).toEqual(['start tcp', 'start http', 'stop tcp']);
  });

  it('keeps the HTTP error if stopping the TCP listener fails too', async () => {
    const { lifecycle, logger } = setup({ start: ['http'], stop: ['tcp'] });
    await expect(lifecycle.start()).rejects.toThrow('http failed');
    expect(logger.lines).toContainEqual(
      expect.stringMatching(/^error stopping the TCP listener failed: .*tcp failed/),
    );
  });

  it('is ready once the child services have settled, and reports what runs where', async () => {
    const { state, lifecycle, servicesStarted, reported } = setup();
    expect(state.current()).toBe('starting');
    await lifecycle.start();
    await flush();
    expect(state.current()).toBe('starting');
    expect(reported).toEqual([]);
    servicesStarted();
    await flush();
    expect(state.current()).toBe('ready');
    expect(reported).toEqual([
      {
        tcp: { host: '127.0.0.1', port: 4449, encoding: 'utf-8' },
        http: { host: DEFAULT_CONFIG.http.host, port: 5151 },
        webUi: 'failed',
        services: {
          playwright: { ...status.services.playwright, enabled: true },
          mcp: { ...status.services.mcp, enabled: false },
        },
        nativeInput: status.input.native,
        tookMs: 1600,
      },
    ]);
  });

  it('stops: state, then pending requests, then each part in order, once', async () => {
    const { calls, lifecycle } = setup();
    const first = lifecycle.stop('SIGINT');
    expect(lifecycle.stop()).toBe(first);
    await first;
    expect(calls).toEqual([
      'end requests unavailable while stopping',
      'stop http',
      'stop tcp',
      'stop services',
      'stop input',
    ]);
  });

  it('does not report ready after a stop has begun', async () => {
    const { lifecycle, state, servicesStarted, reported } = setup();
    await lifecycle.start();
    await lifecycle.stop();
    servicesStarted();
    await flush();
    expect(state.current()).toBe('stopping');
    expect(reported).toEqual([]);
  });

  it('stops every part even if one fails, then rethrows', async () => {
    const { calls, lifecycle, logger } = setup({ stop: ['http'] });
    await expect(lifecycle.stop()).rejects.toThrow('http failed');
    expect(calls).toContain('stop tcp');
    expect(calls).toContain('stop services');
    // With the stack, as for every failure nobody expected.
    expect(logger.lines).toContainEqual(
      expect.stringMatching(/^error shutdown failed: Error: http failed\n +at /),
    );
  });

  it('collects several failures into one AggregateError', async () => {
    const { lifecycle } = setup({ stop: ['tcp', 'services'] });
    const error = await lifecycle.stop().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AggregateError);
    expect((error as AggregateError).errors).toHaveLength(2);
  });

  it('logs a failing ready report instead of leaving an unhandled rejection', async () => {
    const logger = new MemoryLogger();
    const lifecycle = new BridgeLifecycleService({
      state: new LifecycleState(),
      tcp: { start: () => Promise.resolve(4449), stop: () => Promise.resolve() },
      http: {
        start: () => Promise.resolve({ port: 5151, webUi: 'off' }),
        stop: () => Promise.resolve(),
      },
      childServices: { startEnabled: () => Promise.resolve(), stopAll: () => Promise.resolve() },
      inputQueue: { drain: () => Promise.resolve() },
      shutdown: { abort: () => undefined },
      readyReport: {
        ready: () => {
          throw new Error('summary broke');
        },
      },
      status: { status: () => status },
      config: DEFAULT_CONFIG,
      clock: { now: () => STARTED_AT },
      logger,
    });
    await lifecycle.start();
    await flush();
    expect(logger.lines.join('\n')).toContain('summary broke');
  });
});
