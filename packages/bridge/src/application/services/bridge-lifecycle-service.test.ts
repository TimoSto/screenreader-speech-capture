import { describe, expect, it } from 'vitest';
import { MemoryLogger } from '../../../test/fakes.js';
import { LifecycleState } from '../../domain/lifecycle-state.js';
import type { AppError } from '../../domain/errors.js';
import type { Listener } from '../ports/out/listener.js';
import { BridgeLifecycleService } from './bridge-lifecycle-service.js';

type Part = 'tcp' | 'http' | 'services';

interface Failures {
  start?: Part[];
  stop?: Part[];
}

/** Records the lifecycle calls in order, across all fakes. */
function setup(fail: Failures = {}) {
  const calls: string[] = [];
  let servicesStarted!: () => void;
  let uiLoaded!: () => void;
  const logger = new MemoryLogger();
  const state = new LifecycleState();
  const run = (action: 'start' | 'stop', part: Part) => {
    calls.push(`${action} ${part}`);
    return fail[action]?.includes(part)
      ? Promise.reject(new Error(`${part} failed`))
      : Promise.resolve();
  };
  const listener = (part: Part, port: number): Listener => ({
    start: () => run('start', part).then(() => port),
    stop: () => run('stop', part),
  });
  const lifecycle = new BridgeLifecycleService({
    state,
    tcp: listener('tcp', 4449),
    http: listener('http', 5151),
    httpListening: (port) => {
      calls.push(`http listening on ${port}`);
      return new Promise<void>((resolve) => (uiLoaded = resolve));
    },
    childServices: {
      startEnabled: () => {
        calls.push('start services');
        return new Promise<void>((resolve) => (servicesStarted = resolve));
      },
      stopAll: () => run('stop', 'services'),
    },
    shutdown: {
      abort: (reason: AppError) =>
        void calls.push(`end requests ${reason.kind} while ${state.current()}`),
    },
    readyMessage: (ports) => `ready on ${ports.tcp} and ${ports.http}`,
    logger,
  });
  return {
    calls,
    logger,
    lifecycle,
    state,
    uiLoaded: () => uiLoaded(),
    servicesStarted: () => servicesStarted(),
    /** Starts the bridge and lets the UI load at once. */
    start: async () => {
      const started = lifecycle.start();
      await flush();
      uiLoaded();
      return started;
    },
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('BridgeLifecycleService', () => {
  it('starts TCP, then HTTP, then the child services once the UI has loaded', async () => {
    const { calls, lifecycle, uiLoaded } = setup();
    const started = lifecycle.start();
    await flush();
    expect(calls).toEqual(['start tcp', 'start http', 'http listening on 5151']);
    uiLoaded();
    await expect(started).resolves.toEqual({ tcp: 4449, http: 5151 });
    expect(calls.at(-1)).toBe('start services');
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

  it('is ready once the child services have settled', async () => {
    const { state, start, servicesStarted, logger } = setup();
    expect(state.current()).toBe('starting');
    await start();
    await flush();
    expect(state.current()).toBe('starting');
    servicesStarted();
    await flush();
    expect(state.current()).toBe('ready');
    expect(logger.lines).toContain('info ready on 4449 and 5151');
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
    ]);
  });

  it('does not report ready after a stop has begun', async () => {
    const { lifecycle, state, start, servicesStarted, logger } = setup();
    await start();
    await lifecycle.stop();
    servicesStarted();
    await flush();
    expect(state.current()).toBe('stopping');
    expect(logger.lines).not.toContain('info ready on 4449 and 5151');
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

  it('logs a failing UI load and still starts, so the listeners are not left behind', async () => {
    const logger = new MemoryLogger();
    const lifecycle = new BridgeLifecycleService({
      state: new LifecycleState(),
      tcp: { start: () => Promise.resolve(4449), stop: () => Promise.resolve() },
      http: { start: () => Promise.resolve(5151), stop: () => Promise.resolve() },
      httpListening: () => Promise.reject(new Error('ui broke')),
      childServices: { startEnabled: () => Promise.resolve(), stopAll: () => Promise.resolve() },
      shutdown: { abort: () => undefined },
      readyMessage: () => 'ready',
      logger,
    });
    await expect(lifecycle.start()).resolves.toEqual({ tcp: 4449, http: 5151 });
    expect(logger.lines.join('\n')).toContain('ui broke');
  });

  it('logs a failing ready message instead of leaving an unhandled rejection', async () => {
    const logger = new MemoryLogger();
    const lifecycle = new BridgeLifecycleService({
      state: new LifecycleState(),
      tcp: { start: () => Promise.resolve(4449), stop: () => Promise.resolve() },
      http: { start: () => Promise.resolve(5151), stop: () => Promise.resolve() },
      httpListening: () => Promise.resolve(),
      childServices: { startEnabled: () => Promise.resolve(), stopAll: () => Promise.resolve() },
      shutdown: { abort: () => undefined },
      readyMessage: () => {
        throw new Error('summary broke');
      },
      logger,
    });
    await lifecycle.start();
    await flush();
    expect(logger.lines.join('\n')).toContain('summary broke');
  });
});
