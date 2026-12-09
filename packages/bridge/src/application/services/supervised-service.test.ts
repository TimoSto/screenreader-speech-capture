import { describe, expect, it } from 'vitest';
import { FakeClock, FakeProcessRunner, MemoryLogger, settle } from '../../../test/fakes.js';
import { RESTART_POLICY } from '../../domain/child-service.js';
import { READY_TIMEOUT_MS, SupervisedService } from './supervised-service.js';

function setup(configure: (runner: FakeProcessRunner) => void = () => undefined) {
  const runner = new FakeProcessRunner();
  configure(runner);
  const clock = new FakeClock();
  const logger = new MemoryLogger();
  const service = new SupervisedService({
    name: 'playwright',
    settings: { port: 3000, version: null },
    defaultVersion: '9.9.9',
    runner,
    clock,
    logger,
  });
  /** Starts it and lets what needs no time happen. */
  const start = async () => {
    const settled = service.start();
    await clock.advance(0);
    return { settled };
  };
  return { service, runner, clock, logger, start };
}

describe('SupervisedService', () => {
  it('is running once the port answers', async () => {
    const { service, clock, logger, start } = setup();
    expect(service.status()).toMatchObject({ state: 'stopped', version: '9.9.9', port: 3000 });
    await start();
    await clock.advance(200);
    expect(service.status()).toMatchObject({ state: 'running', restarts: 0, lastError: null });
    expect(service.pid()).toBe(100);
    expect(logger.lines).toEqual([
      'info starting playwright 9.9.9',
      'info playwright running (0.0s)',
    ]);
  });

  it('does nothing when started while running', async () => {
    const { service, runner, clock, start } = setup();
    await start();
    await clock.advance(200);
    await service.start();
    expect(runner.processes).toHaveLength(1);
  });

  it('restarts with a growing delay and gives up after 5 crashes in a row', async () => {
    const { service, clock, logger, start } = setup((runner) => {
      runner.opensPort = false;
      runner.onSpawn = (process) => process.end({ code: 3 });
    });
    const { settled } = await start();
    await clock.advance(60_000);
    await settled;
    expect(service.status()).toMatchObject({
      state: 'failed',
      restarts: 4,
      exitCode: 3,
      lastError: 'exited with code 3',
    });
    expect(logger.lines.filter((line) => line.includes('exited'))).toEqual([
      'error playwright exited with code 3, restart 1 in 1 s',
      'error playwright exited with code 3, restart 2 in 2 s',
      'error playwright exited with code 3, restart 3 in 4 s',
      'error playwright exited with code 3, restart 4 in 8 s',
      'error playwright exited with code 3, 5 crashes in a row: giving up. Restart the bridge to try again',
    ]);
  });

  it('starts the count again after a stable run', async () => {
    const { service, runner, clock, logger, start } = setup();
    await start();
    await clock.advance(200);
    runner.processes[0]!.end({ signal: 'SIGSEGV' });
    await clock.advance(1200);
    await clock.advance(RESTART_POLICY.stableMs);
    runner.processes[1]!.end({ code: 1 });
    await clock.advance(0);
    expect(logger.lines.at(-1)).toBe('error playwright exited with code 1, restart 2 in 1 s');
    expect(runner.processes[0]!.kills).toBe(1);
    expect(service.status().state).toBe('crashed');
    expect(service.pid()).toBeNull();
  });

  it('counts a failed preparation as a crash', async () => {
    const { service, clock, start } = setup((runner) => {
      runner.failPrepare = new Error('npm failed');
    });
    await start();
    await clock.advance(60_000);
    expect(service.status()).toMatchObject({
      state: 'failed',
      lastError: 'could not be prepared: npm failed',
    });
  });

  it('counts a spawn that throws as a crash', async () => {
    const { service, clock, start } = setup((runner) => {
      runner.failSpawn = new Error('bad argument');
    });
    await start();
    await clock.advance(60_000);
    expect(service.status()).toMatchObject({
      state: 'failed',
      restarts: 4,
      lastError: 'could not be started: bad argument',
    });
  });

  it('says why a process never started', async () => {
    const { service, clock, logger, start } = setup((runner) => {
      runner.opensPort = false;
      runner.onSpawn = (process) => process.end({ failure: 'spawn ENOENT' });
    });
    await start();
    expect(service.status().lastError).toBe('could not be started: spawn ENOENT');
    expect(logger.lines).toContain('error playwright could not be started: spawn ENOENT');
    expect(logger.lines).toContain('error playwright failed to start, restart 1 in 1 s');
    await clock.advance(0);
  });

  it('does not spawn while something else holds the port', async () => {
    const { service, runner, start } = setup((runner) => {
      runner.portHeld = true;
    });
    await start();
    expect(runner.processes).toHaveLength(0);
    expect(service.status().lastError).toContain('port 3000 is already in use');
  });

  it('kills a process that does not open its port in time', async () => {
    const { service, runner, clock, start } = setup((runner) => {
      runner.opensPort = false;
    });
    await start();
    await clock.advance(READY_TIMEOUT_MS - 1);
    expect(runner.processes[0]!.kills).toBe(0);
    await clock.advance(1 + 200);
    expect(runner.processes[0]!.kills).toBeGreaterThan(0);
    expect(service.status()).toMatchObject({
      state: 'crashed',
      lastError: 'did not open port 3000 in time',
    });
  });

  it('spawns nothing when stopped during the preparation', async () => {
    let done!: () => void;
    const { service, runner, clock, start } = setup((runner) => {
      runner.hold = new Promise(() => {});
      runner.winddown = new Promise((resolve) => (done = resolve));
    });
    const { settled } = await start();
    const stopped = settle(service.stop());
    await settled;
    expect(runner.prepared[0]!.aborted).toBe(true);
    // The preparation may still be ending what it runs.
    await clock.advance(0);
    expect(stopped.done).toBe(false);
    done();
    await clock.advance(0);
    expect(stopped.done).toBe(true);
    expect(runner.processes).toHaveLength(0);
    expect(service.status().state).toBe('stopped');
  });

  it('waits on stop until the rest of a crashed process is killed', async () => {
    let killed!: () => void;
    const { service, runner, clock, start } = setup();
    await start();
    runner.processes[0]!.holdKill = new Promise((resolve) => (killed = resolve));
    runner.processes[0]!.end({ code: 1 });
    await clock.advance(0);
    const stopped = settle(service.stop());
    await clock.advance(0);
    expect(stopped.done).toBe(false);
    killed();
    await clock.advance(0);
    expect(stopped.done).toBe(true);
  });

  it('does not restart when stopped during the delay', async () => {
    const { service, runner, clock, start } = setup();
    await start();
    runner.processes[0]!.end({ code: 1 });
    await clock.advance(0);
    await service.stop();
    await clock.advance(60_000);
    expect(runner.processes).toHaveLength(1);
    expect(service.status().state).toBe('stopped');
  });

  it('kills the process on stop, and a new start has fresh counts', async () => {
    const { service, runner, clock, logger, start } = setup();
    await start();
    runner.processes[0]!.end({ code: 1 });
    await clock.advance(1200);
    expect(service.status()).toMatchObject({ state: 'running', restarts: 1, exitCode: 1 });
    await service.stop();
    expect(runner.processes[1]!.kills).toBe(1);
    expect(logger.lines.at(-1)).toBe('info playwright stopped');
    await start();
    await clock.advance(200);
    expect(service.status()).toMatchObject({
      state: 'running',
      restarts: 0,
      exitCode: null,
      lastError: null,
    });
  });
});
